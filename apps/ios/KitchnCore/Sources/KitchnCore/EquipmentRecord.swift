import Foundation

/// Fiche d'un équipement (extrait de `EquipmentDto`). Une fiche = une machine.
public struct EquipmentRecord: Decodable, Equatable, Identifiable, Sendable {
  struct Named: Decodable, Equatable, Sendable {
    let id: String
    let name: String
  }

  public let id: String
  /// Le nom donné par la personne, sinon le type
  public let title: String
  let name: String?
  let establishment: Named
  let library: Named
  let thermalClass: String
  let type: Named?
  let customType: String?
  let brand: Named?
  let customBrand: String?
  let model: String?
  let serialNumber: String?
  let location: String?
  /// « 2023-04-01 »
  let purchaseDate: String?
  /// `MONTH` ou `YEAR` : le jour n'est pas connu
  let purchasePrecision: String?
  let warranty: String
  let warrantyEnd: String?
  let power: Double?
  public let description: String?
  let attributes: [String: AttributeValue]
  let plateDetails: [PlateDetail]?
  let archivedAt: Date?
  let version: Int
  let allowedActions: [String]

  public var establishmentID: String { establishment.id }
  public var libraryID: String { library.id }
  var brandName: String? { brand?.name ?? customBrand }
  public var isArchived: Bool { archivedAt != nil }
  public var canUpdate: Bool { allowedActions.contains("update") }
  public var canArchive: Bool { allowedActions.contains("archive") }
  public var canRestore: Bool { allowedActions.contains("restore") }
  public var canMove: Bool { allowedActions.contains("move") }
  public var canAddDocument: Bool { allowedActions.contains("add_document") }

  /// « Le Zinc · Cuisine · Froid »
  public var place: String {
    let thermal: String? =
      switch thermalClass {
      case "HOT": "Chaud"
      case "COLD": "Froid"
      default: nil
      }
    return [establishment.name, library.name, thermal].compactMap(\.self).joined(separator: " · ")
  }

  enum CodingKeys: String, CodingKey {
    case id, name, establishment, library, brand, model, description, attributes, version
    case title = "display_name"
    case thermalClass = "thermal_class"
    case type = "equipment_type"
    case customType = "custom_type_name"
    case customBrand = "custom_brand_name"
    case serialNumber = "serial_number"
    case location = "location_in_establishment"
    case purchaseDate = "purchase_date"
    case purchasePrecision = "purchase_date_precision"
    case warranty = "warranty_status"
    case warrantyEnd = "warranty_end_date"
    case power = "power_kw"
    case plateDetails = "plate_details"
    case archivedAt = "archived_at"
    case allowedActions = "allowed_actions"
  }
}

/// Valeur d'une caractéristique du catalogue : texte, nombre ou oui / non.
enum AttributeValue: Codable, Equatable, Sendable {
  case text(String)
  case number(Double)
  case flag(Bool)

  init(from decoder: any Decoder) throws {
    let container = try decoder.singleValueContainer()
    if let flag = try? container.decode(Bool.self) {
      self = .flag(flag)
    } else if let number = try? container.decode(Double.self) {
      self = .number(number)
    } else {
      self = .text(try container.decode(String.self))
    }
  }

  func encode(to encoder: any Encoder) throws {
    var container = encoder.singleValueContainer()
    switch self {
    case .text(let text): try container.encode(text)
    case .number(let number): try container.encode(number)
    case .flag(let flag): try container.encode(flag)
    }
  }

  func label(unit: String?) -> String {
    switch self {
    case .text(let text): text
    case .number(let number): [decimal(number), unit].compactMap(\.self).joined(separator: " ")
    case .flag(let flag): flag ? "Oui" : "Non"
    }
  }
}

/// « 7,5 »
func decimal(_ number: Double) -> String {
  number.formatted(
    .number.precision(.fractionLength(0...2)).locale(Locale(identifier: "fr_FR")))
}

/// Ligne d'une fiche : « Marque », « Rational ».
public struct EquipmentFact: Equatable, Identifiable, Sendable {
  public let label: String
  public let value: String
  /// La plaque peut reprendre un libellé de la fiche, avec une autre valeur
  public var id: String { "\(label) \(value)" }
}

extension EquipmentRecord {
  /// Seulement ce qui est renseigné. `details` donne le libellé des caractéristiques ; inconnues, elles sont omises.
  func facts(details: [TypeAttribute]) -> [EquipmentFact] {
    let known: [(String, String?)] = [
      ("Type", type?.name ?? customType),
      ("Marque", brandName),
      ("Modèle", model),
      ("N° de série", serialNumber),
      ("Emplacement", location),
      ("Achat", purchaseDate.flatMap { APIDay.label($0, precision: purchasePrecision) }),
      ("Garantie", warrantyLabel),
      ("Puissance", power.map { "\(decimal($0)) kW" }),
    ]
    let extra = details.map { detail in
      (detail.label, attributes[detail.code]?.label(unit: detail.unit))
    }
    let plate = (plateDetails ?? []).map { ($0.label, Optional($0.value)) }
    return (known + extra + plate).compactMap { label, value in
      value.map { EquipmentFact(label: label, value: $0) }
    }
  }

  private var warrantyLabel: String? {
    switch warranty {
    case "YES": warrantyEnd.flatMap(APIDay.date).map { "Jusqu'au \($0.day)" } ?? "Oui"
    case "NO": "Non"
    default: nil
    }
  }
}

/// Photo ou document d'une fiche (`EquipmentDocumentDto`).
public struct EquipmentDocument: Decodable, Equatable, Identifiable, Sendable {
  public enum Kind: String, CaseIterable, Sendable {
    case photo = "PHOTO"
    case plate = "SERIAL_PLATE"
    case warranty = "WARRANTY"
    case invoice = "INVOICE"
    case manual = "MANUAL"
    case other = "OTHER"

    /// Proposés pour un PDF
    public static let papers: [Kind] = [.warranty, .invoice, .manual, .other]

    public var label: String {
      switch self {
      case .photo: "Photo"
      case .plate: "Plaque signalétique"
      case .warranty: "Garantie"
      case .invoice: "Facture"
      case .manual: "Notice"
      case .other: "Autre document"
      }
    }
  }

  public let id: String
  let kind: String
  let name: String?
  let fileName: String
  let type: String

  /// Lisible dans la visionneuse du système : photo ou PDF.
  public var media: Media {
    Media(path: "v1/equipment-documents/\(id)/download", type: type, state: .ready)
  }

  public var isPhoto: Bool { type.hasPrefix("image/") }

  public var title: String {
    if let name { return name }
    return switch Kind(rawValue: kind) {
    case nil, .photo, .other: fileName
    case let kind?: kind.label
    }
  }

  enum CodingKeys: String, CodingKey {
    case id, kind
    case name = "title"
    case fileName = "original_name"
    case type = "mime_type"
  }
}

/// Caractéristique attendue pour un type du catalogue (`TypeAttributeDto`).
public struct TypeAttribute: Decodable, Equatable, Identifiable, Sendable {
  let code: String
  let label: String
  let valueType: String
  let unit: String?
  let allowedValues: [String]?
  public let isRequired: Bool

  public var id: String { code }
  public var isNumber: Bool { valueType == "NUMBER" }

  /// « Volume (L) »
  public var title: String { unit.map { "\(label) (\($0))" } ?? label }

  /// Choix proposés ; `nil` pour une saisie libre.
  public var choices: [String]? {
    switch valueType {
    case "BOOLEAN": ["Oui", "Non"]
    case "ENUM": allowedValues ?? []
    default: nil
    }
  }

  /// Saisie à envoyer ; `nil` si elle est vide. Un nombre illisible part tel quel : l'API dit ce qui ne va pas.
  func value(of text: String) -> AttributeValue? {
    let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return nil }
    switch valueType {
    case "BOOLEAN": return .flag(text == "Oui")
    case "NUMBER":
      guard let number = Double(text.replacing(",", with: ".")), number.isFinite else {
        return .text(text)
      }
      return .number(number)
    default: return .text(text)
    }
  }

  enum CodingKeys: String, CodingKey {
    case code, label, unit
    case valueType = "value_type"
    case allowedValues = "allowed_values"
    case isRequired = "is_required"
  }
}
