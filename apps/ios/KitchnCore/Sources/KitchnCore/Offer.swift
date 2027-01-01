import Foundation

/// Demande proposée à un technicien (`OfferDto`).
public struct Offer: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let status: OfferStatus
  public let urgency: Urgency
  public let description: String
  public let equipment: EquipmentSheet
  public let place: Place
  /// Mission née de l'acceptation
  public let assignmentID: String?
  /// Le client a accepté des frais plus élevés pour trouver un technicien
  public let isFeeIncreased: Bool
  let distance: Double?
  let feeCents: Int
  let currency: String
  let offeredAt: Date
  let respondedAt: Date?
  let allowedActions: [String]

  public var canAccept: Bool { allowedActions.contains("accept") }
  public var canDecline: Bool { allowedActions.contains("decline") }

  /// Ce que le technicien perçoit pour se déplacer.
  public var fee: String { money(feeCents, currency: currency) }

  /// « Restaurant · Paris (75011) · à 4 km »
  public var location: String {
    let distance = distance.map { "à \(Int($0.rounded())) km" }
    return [place.area, distance].compactMap(\.self).joined(separator: " · ")
  }

  public var dateLabel: String {
    guard status != .pending else { return "Reçue le \(offeredAt.dayAndTime)" }
    return respondedAt.map { "\(status.label) le \($0.dayAndTime)" } ?? status.label
  }

  public init(from decoder: any Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    id = try values.decode(String.self, forKey: .id)
    status = try values.decode(OfferStatus.self, forKey: .status)
    urgency = try Urgency(from: decoder)
    description = try values.decode(String.self, forKey: .description)
    equipment = try values.decode(EquipmentSheet.self, forKey: .equipment)
    place = try values.decode(Place.self, forKey: .place)
    assignmentID = try values.decodeIfPresent(String.self, forKey: .assignmentID)
    isFeeIncreased = try values.decode(Bool.self, forKey: .isFeeIncreased)
    distance = try values.decodeIfPresent(Double.self, forKey: .distance)
    feeCents = try values.decode(Int.self, forKey: .feeCents)
    currency = try values.decode(String.self, forKey: .currency)
    offeredAt = try values.decode(Date.self, forKey: .offeredAt)
    respondedAt = try values.decodeIfPresent(Date.self, forKey: .respondedAt)
    allowedActions = try values.decode([String].self, forKey: .allowedActions)
  }

  enum CodingKeys: String, CodingKey {
    case id, status, description, equipment, place, currency
    case assignmentID = "assignment_id"
    case isFeeIncreased = "price_increased"
    case distance = "distance_km"
    case feeCents = "technician_fee_cents"
    case offeredAt = "offered_at"
    case respondedAt = "responded_at"
    case allowedActions = "allowed_actions"
  }
}

public enum OfferStatus: String, Decodable, Sendable {
  case pending = "PENDING"
  case accepted = "ACCEPTED"
  case declined = "DECLINED"
  case expired = "EXPIRED"
  case taken = "TAKEN"
  case withdrawn = "WITHDRAWN"
  /// Statut ajouté à l'API après cette version
  case unknown

  public init(from decoder: any Decoder) throws {
    let value = try decoder.singleValueContainer().decode(String.self)
    self = Self(rawValue: value) ?? .unknown
  }

  /// Mêmes libellés que sur le site (apps/web/lib/technician/offers.ts).
  public var label: String {
    switch self {
    case .pending: "En attente de votre réponse"
    case .accepted: "Acceptée"
    case .declined: "Déclinée"
    case .expired: "Expirée"
    case .taken: "Prise par un autre technicien"
    case .withdrawn: "Retirée par le client"
    case .unknown: "Proposition close"
    }
  }
}

/// Délai souhaité par le client.
public struct Urgency: Decodable, Equatable, Sendable {
  let value: String
  let scheduledFor: Date?

  public var isUrgent: Bool { value == "URGENT" }
  var isScheduled: Bool { value == "SCHEDULED" }

  public var label: String {
    switch value {
    case "URGENT": "Urgente"
    case "SCHEDULED": scheduledFor.map { "Planifiée le \($0.dayAndTime)" } ?? "Planifiée"
    default: "Normale"
    }
  }

  enum CodingKeys: String, CodingKey {
    case value = "urgency"
    case scheduledFor = "scheduled_for"
  }
}

/// Lieu de l'intervention. Avant l'acceptation, l'API ne donne que la ville et le type de lieu.
public struct Place: Decodable, Equatable, Sendable {
  public let name: String?
  public let contactName: String?
  public let contactPhone: String?
  public let accessInstructions: String?
  let kindCode: String?
  let city: String
  let postalCode: String
  let line1: String?
  let line2: String?
  let hasAccessPhoto: Bool?

  /// Mêmes libellés que sur le site (apps/web/lib/customer/establishment-kinds.ts).
  public var kind: String? {
    switch kindCode {
    case "RESTAURANT": "Restaurant"
    case "BAR_CAFE": "Bar ou café"
    case "HOTEL": "Hôtel"
    case "SCHOOL_CANTEEN": "Cantine scolaire"
    case "COMPANY_CANTEEN": "Cantine d'entreprise"
    case "HEALTHCARE_CANTEEN": "Restauration en établissement de santé"
    case "DARK_KITCHEN": "Dark kitchen"
    case "CATERER": "Traiteur"
    case "BAKERY": "Boulangerie"
    default: nil
    }
  }

  /// « Restaurant · Paris (75011) »
  var area: String {
    [kind, "\(city) (\(postalCode))"].compactMap(\.self).joined(separator: " · ")
  }

  public var address: String {
    [line1, line2, "\(postalCode) \(city)"].compactMap(\.self).joined(separator: "\n")
  }

  /// « Le Zinc, 12 rue des Lilas, Paris »
  public var summary: String {
    [name, line1, city].compactMap(\.self).joined(separator: ", ")
  }

  /// Itinéraire en voiture dans Plans.
  public var directions: URL? {
    guard let line1 else { return nil }
    var link = URLComponents(string: "https://maps.apple.com/")
    link?.queryItems = [
      URLQueryItem(name: "daddr", value: "\(line1), \(postalCode) \(city)"),
      URLQueryItem(name: "dirflg", value: "d"),
    ]
    return link?.url
  }

  public var call: URL? {
    guard let number = contactPhone?.filter({ $0.isASCII && ($0.isNumber || $0 == "+") }),
      !number.isEmpty
    else { return nil }
    return URL(string: "tel:\(number)")
  }

  enum CodingKeys: String, CodingKey {
    case name, city
    case contactName = "contact_name"
    case contactPhone = "contact_phone"
    case accessInstructions = "access_instructions"
    case kindCode = "kind"
    case postalCode = "postal_code"
    case line1 = "address_line1"
    case line2 = "address_line2"
    case hasAccessPhoto = "has_access_photo"
  }
}

/// Équipement en panne, tel que le client l'a décrit au moment de sa demande. Tout peut manquer.
public struct EquipmentSheet: Decodable, Equatable, Sendable {
  public struct Fact: Equatable, Identifiable, Sendable {
    public let label: String
    public let value: String

    public var id: String { "\(label) \(value)" }
  }

  struct Named: Decodable, Equatable, Sendable { let name: String }

  let displayName: String?
  let thermalClass: String?
  let type: Named?
  let customType: String?
  let brand: Named?
  let customBrand: String?
  let model: String?
  let power: Decimal?
  let knownIssues: String?
  let issueFrequency: String?
  let serialNumber: String?
  let location: String?
  /// Après l'acceptation seulement
  let plateDetails: [PlateDetail]?

  private var typeName: String? { type?.name ?? customType }

  public var name: String {
    if let displayName, !displayName.isEmpty { return displayName }
    return typeName ?? "Équipement"
  }

  /// Mêmes lignes que sur le site (apps/web/components/technician/equipment-facts.tsx).
  public var facts: [Fact] {
    let french = Locale(identifier: "fr_FR")
    let rows: [(String, String?)] = [
      ("Type", typeName == name ? nil : typeName),
      ("Famille", ["HOT": "Chaud", "COLD": "Froid"][thermalClass ?? ""]),
      ("Marque", brand?.name ?? customBrand),
      ("Modèle", model),
      ("Numéro de série", serialNumber),
      ("Puissance", power.map { "\($0.formatted(.number.locale(french))) kW" }),
      ("Emplacement", location),
      (
        "Fréquence de la panne",
        ["ONCE": "Une fois", "SEVERAL": "Plusieurs fois", "FREQUENT": "Souvent"][
          issueFrequency ?? ""]
      ),
      ("Problèmes connus", knownIssues),
    ]
    let plate = (plateDetails ?? []).map { ($0.label, Optional($0.value)) }
    return (rows + plate).compactMap { label, value in
      value.flatMap { $0.isEmpty ? nil : Fact(label: label, value: $0) }
    }
  }

  enum CodingKeys: String, CodingKey {
    case brand, model
    case displayName = "display_name"
    case thermalClass = "thermal_class"
    case type = "equipment_type"
    case customType = "custom_type_name"
    case customBrand = "custom_brand_name"
    case power = "power_kw"
    case knownIssues = "known_issues"
    case issueFrequency = "issue_frequency"
    case serialNumber = "serial_number"
    case location = "location_in_establishment"
    case plateDetails = "plate_details"
  }
}
