import Foundation
import Observation

/// Ajout d'un équipement : type, caractéristiques attendues, de quoi le reconnaître. L'API vérifie tout.
@MainActor
@Observable
public final class EquipmentForm: PlateForm {
  public enum State: Equatable, Sendable {
    case loading
    case ready
    /// Aucun rangement dans l'établissement, et pas le droit d'en créer un
    case noLibrary
    case failed(message: String)
  }

  /// Type d'équipement : du catalogue, ou écrit par la personne
  public enum Kind: Equatable, Sendable {
    case catalog(SkillType)
    case custom(String)

    public var name: String {
      switch self {
      case .catalog(let type): type.name
      case .custom(let name): name
      }
    }
  }

  public enum Thermal: String, CaseIterable, Sendable {
    case hot = "HOT"
    case cold = "COLD"

    public var label: String {
      switch self {
      case .hot: "Du chaud"
      case .cold: "Du froid"
      }
    }
  }

  public struct Added: Equatable, Sendable {
    /// La première fiche créée
    public let equipmentID: String
    public let count: Int
    /// L'équipement est ajouté, mais pas sa photo ou celle de sa plaque
    public let isPhotoMissing: Bool
  }

  public static let quantities = 1...20
  /// Rangement créé pour un établissement qui n'en a pas encore, comme sur le site
  private static let firstLibrary = "Cuisine"

  public private(set) var state = State.loading
  public private(set) var libraries: [EquipmentLibrary] = []
  public var libraryID: String?
  public private(set) var kind: Kind?
  /// Demandé pour un type écrit par la personne ; le catalogue le sait déjà
  public var thermal: Thermal?
  public private(set) var attributes: [TypeAttribute] = []
  /// Saisie par caractéristique
  public var values: [String: String] = [:]
  public var quantity = 1
  public var name = ""
  public var brand = "" { didSet { if chosenBrand?.name != brand { chosenBrand = nil } } }
  public private(set) var brandSuggestions: [EquipmentBrand] = []
  public var model = ""
  public var serialNumber = ""
  /// En kW
  public var power = ""
  public var location = ""
  public var photo: UploadedFile?
  /// Première étape, facultative : la plaque se lit pendant que la personne remplit la suite
  public private(set) var asksForPlate = true
  public let plate: PlateScan
  public private(set) var isSending = false
  public private(set) var error: String?

  private var types: [SkillType] = []
  private var chosenBrand: EquipmentBrand?
  /// Caractéristiques pas encore lues : l'envoi les redemande d'abord
  private var needsAttributes = false
  /// La même à chaque essai : un ajout dont la réponse s'est perdue n'est pas fait deux fois
  private let key = UUID().uuidString
  private let session: AppSession
  private let establishmentID: String
  private let canCreateLibrary: Bool

  public init(
    session: AppSession, organizationID: String, establishmentID: String, canCreateLibrary: Bool,
    readCodes: @escaping PlateScan.CodeReader
  ) {
    self.session = session
    plate = PlateScan(session: session, organizationID: organizationID, readCodes: readCodes)
    self.establishmentID = establishmentID
    self.canCreateLibrary = canCreateLibrary
  }

  /// Fermer ferait perdre une saisie.
  public var hasInput: Bool { kind != nil || photo != nil || plate.photo != nil }
  /// Sans rangement, le premier est créé avec l'équipement.
  public var createsLibrary: Bool { libraries.isEmpty }

  // MARK: Lecture

  public func load() async {
    state = .loading
    do throws(APIError) {
      libraries = try await session.api.libraries(establishmentID: establishmentID)
      guard !libraries.isEmpty || canCreateLibrary else {
        state = .noLibrary
        return
      }
      libraryID = libraries.first?.id
      types = try await session.api.skillTypes()
      state = .ready
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      state = .failed(message: error.message)
    }
  }

  // MARK: Type

  public func types(matching search: String) -> [SkillType] { types.matching(search) }

  /// Un nom écrit identique à un type du catalogue le choisit.
  public func choose(_ choice: Kind) async {
    var kind = choice
    if case .custom(let name) = choice,
      let known = types.first(where: { $0.name.isSameName(as: name) })
    {
      kind = .catalog(known)
    }
    guard kind != self.kind else { return }
    self.kind = kind
    thermal = nil
    attributes = []
    values = [:]
    error = nil
    needsAttributes = false
    if case .catalog = kind {
      needsAttributes = true
      do throws(APIError) { try await loadAttributes() } catch { show(error) }
    }
  }

  private func loadAttributes() async throws(APIError) {
    guard needsAttributes, case .catalog(let type) = kind else { return }
    let read = try await session.api.attributes(typeID: type.id)
    // Un autre type a pu être choisi pendant la lecture
    guard kind == .catalog(type) else { return }
    attributes = read.filter(\.isRequired) + read.filter { !$0.isRequired }
    needsAttributes = false
  }

  // MARK: Marque

  /// Marques proposées pendant la saisie ; sans réponse, la marque écrite est gardée telle quelle.
  public func suggestBrands() async {
    guard let text = brand.filled, text.count > 1, chosenBrand == nil else {
      brandSuggestions = []
      return
    }
    var typeID: String?
    if case .catalog(let type) = kind { typeID = type.id }
    guard let found = try? await session.api.brands(matching: text, typeID: typeID),
      !Task.isCancelled, brand.filled == text
    else { return }
    if let same = found.first(where: { $0.name.isSameName(as: text) }) {
      choose(same)
    } else {
      brandSuggestions = found
    }
  }

  public func choose(_ suggestion: EquipmentBrand) {
    chosenBrand = suggestion
    brand = suggestion.name
    brandSuggestions = []
  }

  // MARK: Plaque

  /// Photo prise ou non, la personne passe à la suite.
  public func passPlate() {
    asksForPlate = false
    error = nil
  }

  public func text(of field: PlateField) -> String? {
    switch field {
    case .type: kind?.name ?? ""
    case .brand: brand
    case .model: model
    // Propre à chaque appareil
    case .serial: quantity == 1 ? serialNumber : nil
    case .power: power
    }
  }

  public func fill(_ field: PlateField, with value: String, brand known: EquipmentBrand?) {
    switch field {
    case .type:
      guard let type = types.first(where: { $0.name.isSameName(as: value) }) else { return }
      Task { await choose(.catalog(type)) }
    case .brand:
      if let known { choose(known) } else { brand = value }
    case .model: model = value
    case .serial: serialNumber = value
    case .power: power = value
    }
  }

  // MARK: Envoi

  /// Photo refusée avant l'envoi.
  public func report(_ refusal: String) { error = refusal }

  private var missing: String? {
    switch kind {
    case nil: return "Choisissez le type d'équipement."
    case .custom where thermal == nil: return "Précisez s'il produit du chaud ou du froid."
    default: break
    }
    if PowerInput.read(power) == nil { return PowerInput.refusal }
    return attributes.first { $0.isRequired && $0.value(of: values[$0.code] ?? "") == nil }
      .map { "Renseignez : \($0.label.lowercased(with: Locale(identifier: "fr_FR")))." }
  }

  private var input: EquipmentInput {
    var input = EquipmentInput()
    switch kind {
    case .catalog(let type):
      input.typeID = type.id
      let filled = attributes.compactMap { attribute in
        attribute.value(of: values[attribute.code] ?? "").map { (attribute.code, $0) }
      }
      if !filled.isEmpty { input.attributes = Dictionary(uniqueKeysWithValues: filled) }
    case .custom(let name):
      input.customType = name
      input.thermalClass = thermal?.rawValue
    case nil: break
    }
    input.name = name.filled
    if let chosenBrand { input.brandID = chosenBrand.id } else { input.customBrand = brand.filled }
    input.model = model.filled
    // Propre à chaque appareil : il se complète ensuite sur chaque fiche
    input.serialNumber = quantity == 1 ? serialNumber.filled : nil
    input.power = PowerInput.read(power) ?? nil
    input.location = location.filled
    let details = plate.keptDetails
    if !details.isEmpty { input.plateDetails = details }
    return input
  }

  public func send() async -> Added? {
    guard !isSending else { return nil }
    isSending = true
    error = nil
    defer { isSending = false }
    do throws(APIError) {
      try await loadAttributes()
      error = missing
      guard error == nil else { return nil }
      let created = try await session.api.create(
        input, quantity: quantity, libraryID: try await library(), key: key)
      guard let first = created.first else { throw .unreadable }
      var isPhotoMissing = false
      let files: [(UploadedFile?, EquipmentDocument.Kind)] = [
        (plate.photo, .plate), (photo, .photo),
      ]
      for case (let file?, let kind) in files where quantity == 1 {
        do throws(APIError) {
          try await session.api.add(file, as: kind, equipmentID: first.id)
        } catch { isPhotoMissing = true }
      }
      return Added(equipmentID: first.id, count: created.count, isPhotoMissing: isPhotoMissing)
    } catch {
      show(error)
      return nil
    }
  }

  private func library() async throws(APIError) -> String {
    if let libraryID { return libraryID }
    let created = try await session.api.createLibrary(
      named: Self.firstLibrary, establishmentID: establishmentID, key: "\(key):library")
    libraries = [created]
    libraryID = created.id
    return created.id
  }

  private func show(_ failure: APIError) {
    switch failure {
    case .sessionEnded: session.end()
    // La première réponse s'est perdue, puis la saisie a changé
    case .refused(_, "idempotency_key_reused", _):
      error = "Cet équipement est peut-être déjà ajouté : regardez dans la liste."
    default: error = failure.message
    }
  }
}

extension [SkillType] {
  /// Par ordre alphabétique, sans tenir compte des accents ni de la casse.
  func matching(_ search: String) -> [SkillType] {
    let search = search.trimmingCharacters(in: .whitespaces)
    return filter {
      search.isEmpty
        || $0.name.range(
          of: search, options: [.caseInsensitive, .diacriticInsensitive], locale: .french) != nil
    }
    .sorted { $0.name.compare($1.name, locale: .french) == .orderedAscending }
  }
}

extension Locale {
  static let french = Locale(identifier: "fr_FR")
}

extension String {
  func isSameName(as other: String) -> Bool {
    compare(
      other.trimmingCharacters(in: .whitespaces),
      options: [.caseInsensitive, .diacriticInsensitive],
      locale: .french) == .orderedSame
  }
}
