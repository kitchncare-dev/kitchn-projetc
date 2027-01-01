import Foundation
import Observation

/// Champ d'une fiche qu'une plaque signalétique peut remplir.
public enum PlateField: CaseIterable, Sendable {
  case type, brand, model, serial, power
}

typealias PlateValues = [PlateField: String]

/// Autre information écrite sur la plaque : « Tension », « 400 V » (`PlateDetailDto`).
public struct PlateDetail: Codable, Equatable, Identifiable, Sendable {
  public let label: String
  public var value: String
  public var id: String { label }
}

/// Formulaire qu'une plaque peut remplir : ajout d'un équipement, modification d'une fiche.
@MainActor
public protocol PlateForm: AnyObject {
  var plate: PlateScan { get }
  /// Ce qui est à l'écran ; `nil` si le formulaire n'a pas ce champ.
  func text(of field: PlateField) -> String?
  /// `brand` : la marque du catalogue reconnue, si c'en est une.
  func fill(_ field: PlateField, with value: String, brand: EquipmentBrand?)
}

extension PlateForm {
  /// Lit la photo pendant que la personne continue.
  public func scan(_ photo: UploadedFile) { plate.start(photo, for: self) }

  /// La valeur affichée vient de la plaque, et n'a pas été changée depuis.
  public func isFromPlate(_ field: PlateField) -> Bool {
    guard let read = plate.filled[field], let text = text(of: field) else { return false }
    return read.isSameName(as: text)
  }

  /// Valeur lue, différente de celle que la personne a écrite : proposée, jamais imposée.
  public func plateSuggestion(for field: PlateField) -> String? {
    guard let read = plate.suggested[field], let text = text(of: field), !read.isSameName(as: text)
    else { return nil }
    return read
  }

  public func usePlateSuggestion(for field: PlateField) {
    guard let read = plate.suggested[field] else { return }
    plate.put(read, in: field, of: self)
  }
}

/// Scan d'une plaque signalétique (ADR 0030) : le code d'abord, sur l'iPhone ; la photo n'est envoyée que s'il manque la
/// marque, le modèle ou le numéro de série. Rien n'est enregistré par la lecture.
@MainActor
@Observable
public final class PlateScan {
  /// Textes des codes présents sur une image : Vision, dans l'application.
  public typealias CodeReader = @Sendable (Data) async -> [String]

  public enum Status: Equatable, Sendable {
    case idle
    case reading
    case read
    case empty
    /// Sans réseau, ou service arrêté
    case unavailable
    case limit
  }

  public private(set) var status = Status.idle
  /// Jointe à la fiche à l'enregistrement
  public private(set) var photo: UploadedFile?
  /// Tension, gaz, poids… à corriger ou à retirer avant d'enregistrer
  public private(set) var details: [PlateDetail]
  /// Ceux de la dernière photo : inchangés, une nouvelle photo les remplace
  @ObservationIgnored private var readDetails: [PlateDetail] = []
  fileprivate private(set) var filled: PlateValues = [:]
  fileprivate private(set) var suggested: PlateValues = [:]
  private var brand: EquipmentBrand?
  @ObservationIgnored private var task: Task<Void, Never>?

  private let session: AppSession
  private let organizationID: String
  private let readCodes: CodeReader

  init(
    session: AppSession, organizationID: String, details: [PlateDetail] = [],
    readCodes: @escaping CodeReader
  ) {
    self.session = session
    self.details = details
    self.organizationID = organizationID
    self.readCodes = readCodes
  }

  public var message: String? {
    switch status {
    case .idle: nil
    case .reading: "Lecture de la plaque… Continuez, les champs se rempliront."
    case .read: "Plaque lue : vérifiez les valeurs proposées."
    case .empty:
      "Rien de lisible sur cette photo. Remplissez les champs à la main, ou reprenez-la de plus près."
    case .unavailable:
      "La lecture est indisponible pour le moment : remplissez les champs à la main."
    case .limit:
      "Trop de plaques lues en une heure : remplissez les champs à la main, ou réessayez plus tard."
    }
  }

  /// Arrête la lecture et retire la photo ; les champs déjà remplis restent.
  public func clear() {
    task?.cancel()
    photo = nil
    suggested = [:]
    status = .idle
  }

  fileprivate func start(_ photo: UploadedFile, for form: any PlateForm) {
    clear()
    self.photo = photo
    status = .reading
    task = Task { [weak form] in
      guard let form else { return }
      await read(photo, for: form)
    }
  }

  /// Fin de la lecture en cours.
  func finish() async { await task?.value }

  private func read(_ photo: UploadedFile, for form: any PlateForm) async {
    let codes = await readCodes(photo.data).map(PlateCode.init)
    guard !Task.isCancelled else { return }
    let known: PlateValues = [
      .brand: codes.lazy.compactMap(\.brand).first, .model: codes.lazy.compactMap(\.model).first,
      .serial: codes.lazy.compactMap(\.serial).first,
    ].compactMapValues(\.self)
    merge(known, into: form)
    // Marque, modèle et numéro de série connus : rien à demander au modèle
    if known.count == 3 {
      status = .read
      return
    }
    do throws(APIError) {
      let reading = try await session.api.readPlate(photo, organizationID: organizationID)
      guard !Task.isCancelled else { return }
      if known[.brand] == nil, let id = reading.brandID, let name = reading.brandName {
        brand = EquipmentBrand(id: id, name: name)
      }
      // Une valeur donnée par le code n'est pas relue sur l'image
      let read = reading.values.filter { known[$0.key] == nil }.mapValues {
        PlateCode.confirm($0, with: codes)
      }
      merge(read, into: form)
      let found = reading.details ?? []
      merge(found)
      status = known.isEmpty && read.isEmpty && found.isEmpty ? .empty : .read
    } catch {
      guard !Task.isCancelled else { return }
      switch error {
      case .sessionEnded: session.end()
      case .refused(429, _, _): status = .limit
      default: status = known.isEmpty ? .unavailable : .read
      }
    }
  }

  /// Un champ vide est rempli ; un champ déjà saisi garde sa valeur, celle de la plaque est proposée.
  private func merge(_ read: PlateValues, into form: any PlateForm) {
    for (field, value) in read {
      guard let value = value.filled, let text = form.text(of: field) else { continue }
      if text.filled == nil {
        put(value, in: field, of: form)
      } else {
        suggested[field] = value
      }
    }
  }

  /// Une information déjà là reste, sauf si elle vient telle quelle de la photo précédente.
  private func merge(_ found: [PlateDetail]) {
    guard !found.isEmpty else { return }
    let kept = details.map { detail in
      guard readDetails.contains(detail) else { return detail }
      return found.first { $0.label.isSameName(as: detail.label) } ?? detail
    }
    let new = found.filter { detail in !kept.contains { $0.label.isSameName(as: detail.label) } }
    details = Array((kept + new).prefix(30))
    readDetails = found
  }

  /// Par libellé et non par position : un champ encore à l'écran peut se relire après le retrait de sa ligne.
  public func value(of label: String) -> String {
    details.first { $0.label == label }?.value ?? ""
  }

  public func setValue(_ value: String, of label: String) {
    guard let index = details.firstIndex(where: { $0.label == label }) else { return }
    details[index].value = value
  }

  /// Le libellé est lu avant : relire la liste pendant qu'elle change arrête l'application.
  public func removeDetail(_ label: String) {
    details.removeAll { $0.label == label }
  }

  /// À enregistrer : une valeur effacée retire l'information.
  var keptDetails: [PlateDetail] {
    details.compactMap { detail in
      detail.value.filled.map { PlateDetail(label: detail.label, value: $0) }
    }
  }

  fileprivate func put(_ value: String, in field: PlateField, of form: any PlateForm) {
    suggested[field] = nil
    form.fill(field, with: value, brand: brand?.name == value ? brand : nil)
    filled[field] = value
  }
}

extension APIClient {
  /// `POST /v1/organizations/{id}/equipment-plate-readings` : lit la photo, sans rien enregistrer
  func readPlate(_ photo: UploadedFile, organizationID id: String) async throws(APIError)
    -> PlateReading
  {
    // L'API attend la lecture 120 s au plus
    try await send(
      "POST", "v1/organizations/\(id)/equipment-plate-readings", file: photo, timeout: 135
    ).decoded()
  }
}

/// `PlateReadingDto` : un champ non lu est à `null`.
struct PlateReading: Decodable, Equatable, Sendable {
  let brandID: String?
  let brandName: String?
  let typeName: String?
  let model: String?
  let serialNumber: String?
  let power: Double?
  let details: [PlateDetail]?

  var values: PlateValues {
    [
      .type: typeName, .brand: brandName, .model: model, .serial: serialNumber,
      .power: power.map(decimal),
    ].compactMapValues(\.self)
  }

  enum CodingKeys: String, CodingKey {
    case model
    case brandID = "brand_id"
    case brandName = "brand_name"
    case typeName = "equipment_type_name"
    case serialNumber = "serial_number"
    case power = "power_kw"
    case details = "plate_details"
  }
}

/// Puissance écrite par la personne : « 7,5 ». Illisible, l'envoi s'arrête avant l'API.
enum PowerInput {
  static let refusal = "Indiquez la puissance en kW, par exemple 7,5."

  /// `.some(nil)` : rien n'est écrit ; `nil` : illisible.
  static func read(_ text: String) -> Double?? {
    guard let text = text.filled else { return .some(nil) }
    guard let power = Double(text.replacing(",", with: ".")), power.isFinite, power > 0 else {
      return nil
    }
    return power
  }
}
