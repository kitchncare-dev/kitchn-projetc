import Foundation
import Observation

/// Fiche d'un équipement : informations, photos et documents, archivage.
@MainActor
@Observable
public final class EquipmentScreen {
  public struct Content: Equatable, Sendable {
    public let record: EquipmentRecord
    public let facts: [EquipmentFact]
    /// `nil` : illisibles pour le moment
    public let documents: [EquipmentDocument]?
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  public private(set) var state = State.loading
  public private(set) var isChanging = false
  public private(set) var error: String?
  /// Fichier gardé après un échec, pour le renvoyer sans le reprendre
  public private(set) var pending: UploadedFile?
  private var pendingKind = EquipmentDocument.Kind.photo

  private let session: AppSession
  private let equipmentID: String
  private var details: [TypeAttribute]?

  public init(session: AppSession, equipmentID: String) {
    self.session = session
    self.equipmentID = equipmentID
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      await show(try await session.api.equipmentRecord(equipmentID))
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      if case .loaded = state {
        self.error = error.message
      } else {
        state = .failed(message: error.message)
      }
    }
  }

  /// Fiche à jour, relue ou rendue par une modification.
  public func show(_ record: EquipmentRecord) async {
    if details == nil, let typeID = record.type?.id, !record.attributes.isEmpty {
      details = try? await session.api.attributes(typeID: typeID)
    }
    let documents = try? await session.api.documents(equipmentID: equipmentID)
    guard !Task.isCancelled else { return }
    state = .loaded(
      Content(record: record, facts: record.facts(details: details ?? []), documents: documents))
  }

  /// Bibliothèques où déplacer l'équipement ; `nil` après un échec, expliqué dans `error`.
  public func destinations(organizationID: String) async -> [EquipmentLibrary]? {
    guard case .loaded(let content) = state else { return nil }
    error = nil
    do throws(APIError) {
      return try await session.api.libraries(organizationID: organizationID)
        .filter { $0.id != content.record.libraryID }
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
      return nil
    }
  }

  public func move(to library: EquipmentLibrary) async {
    guard case .loaded(let content) = state else { return }
    await change { api throws(APIError) in try await api.move(content.record, to: library.id) }
  }

  public func setArchived(_ isArchived: Bool) async {
    await change { api throws(APIError) in
      try await api.setArchived(isArchived, equipmentID: self.equipmentID)
    }
  }

  public func add(_ file: UploadedFile, as kind: EquipmentDocument.Kind = .photo) async {
    pending = file
    pendingKind = kind
    await resend()
  }

  public func resend() async {
    guard let file = pending else { return }
    let kind = pendingKind
    await change { api throws(APIError) in
      try await api.add(file, as: kind, equipmentID: self.equipmentID)
      self.pending = nil
      return try await api.equipmentRecord(self.equipmentID)
    }
  }

  public func discardFile() {
    pending = nil
    error = nil
  }

  /// Fichier refusé avant l'envoi.
  public func report(_ refusal: String) { error = refusal }

  private func change(
    _ action: @MainActor (APIClient) async throws(APIError) -> EquipmentRecord
  ) async {
    guard !isChanging else { return }
    isChanging = true
    error = nil
    defer { isChanging = false }
    do throws(APIError) {
      await show(try await action(session.api))
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }
}

/// Modification d'une fiche : ce qui distingue l'appareil, comme sur le site.
@MainActor
@Observable
public final class EquipmentEditForm: PlateForm {
  public var name: String
  public var brand: String { didSet { if chosenBrand?.name != brand { chosenBrand = nil } } }
  public var model: String
  public var serialNumber: String
  /// En kW
  public var power: String
  public var location: String
  public var description: String
  public private(set) var isSaving = false
  public private(set) var error: String?

  public let plate: PlateScan

  /// Marque du catalogue lue sur la plaque
  private var chosenBrand: EquipmentBrand?
  private let session: AppSession
  private let record: EquipmentRecord

  public init(
    session: AppSession, organizationID: String, record: EquipmentRecord,
    readCodes: @escaping PlateScan.CodeReader
  ) {
    self.session = session
    plate = PlateScan(
      session: session, organizationID: organizationID, details: record.plateDetails ?? [],
      readCodes: readCodes)
    self.record = record
    name = record.name ?? ""
    brand = record.brandName ?? ""
    model = record.model ?? ""
    serialNumber = record.serialNumber ?? ""
    power = record.power.map(decimal) ?? ""
    location = record.location ?? ""
    description = record.description ?? ""
  }

  public func text(of field: PlateField) -> String? {
    switch field {
    case .type: nil
    case .brand: brand
    case .model: model
    case .serial: serialNumber
    case .power: power
    }
  }

  public func fill(_ field: PlateField, with value: String, brand known: EquipmentBrand?) {
    switch field {
    case .type: break
    case .brand:
      chosenBrand = known
      brand = value
    case .model: model = value
    case .serial: serialNumber = value
    case .power: power = value
    }
  }

  /// Photo refusée avant l'envoi.
  public func report(_ refusal: String) { error = refusal }

  /// `nil` si elle n'a pas changé : une marque retirée du catalogue depuis ne bloque pas le reste.
  private var brandChange: EquipmentChanges.Brand? {
    guard brand.filled != record.brandName else { return nil }
    return .init(id: chosenBrand?.id, custom: chosenBrand == nil ? brand.filled : nil)
  }

  /// La fiche enregistrée, ou `nil` après un refus.
  public func save() async -> EquipmentRecord? {
    guard !isSaving else { return nil }
    guard let power = PowerInput.read(power) else {
      error = PowerInput.refusal
      return nil
    }
    isSaving = true
    error = nil
    defer { isSaving = false }
    do throws(APIError) {
      // La photo d'abord : sa clé la protège d'un doublon si l'enregistrement est refusé puis refait
      if let photo = plate.photo {
        try await session.api.add(photo, as: .plate, equipmentID: record.id)
      }
      return try await session.api.update(
        equipmentID: record.id,
        with: EquipmentChanges(
          name: name.filled, brand: brandChange, model: model.filled,
          serialNumber: serialNumber.filled, power: power, location: location.filled,
          description: description.filled,
          plateDetails: plate.keptDetails == record.plateDetails ?? [] ? nil : plate.keptDetails,
          version: record.version))
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
      return nil
    }
  }
}

extension String {
  /// Sans espaces autour ; `nil` si rien n'est écrit.
  var filled: String? {
    let text = trimmingCharacters(in: .whitespacesAndNewlines)
    return text.isEmpty ? nil : text
  }
}
