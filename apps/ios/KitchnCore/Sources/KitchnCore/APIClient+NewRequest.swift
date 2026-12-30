import Foundation

/// Création d'une demande : ce qu'il faut pour la remplir, puis brouillon, photos et envoi.
extension APIClient {
  private static let pageSize = 100
  /// Au-delà, la recherche ne porte que sur les équipements les plus demandés, comme sur le site
  private static let maximumEquipment = 500

  /// `GET /v1/organizations/{id}/establishments`, sans les établissements archivés
  func establishments(organizationID: String) async throws(APIError) -> [Establishment] {
    let query = [URLQueryItem(name: "limit", value: String(Self.pageSize))]
    let page: Page<Establishment> = try await send(
      "GET", "v1/organizations/\(organizationID)/establishments", query: query
    ).decoded()
    return page.items.filter { $0.archivedAt == nil }
  }

  /// `GET /v1/organizations/{id}/equipment`, les plus souvent en demande d'abord
  func equipment(
    organizationID: String, establishmentID: String
  ) async throws(APIError) -> [Equipment] {
    var all: [Equipment] = []
    while all.count < Self.maximumEquipment {
      let query = [
        URLQueryItem(name: "establishment_id", value: establishmentID),
        URLQueryItem(name: "sort", value: "MOST_REQUESTED"),
        URLQueryItem(name: "limit", value: String(Self.pageSize)),
        URLQueryItem(name: "offset", value: String(all.count)),
      ]
      let page: Page<Equipment> = try await send(
        "GET", "v1/organizations/\(organizationID)/equipment", query: query
      ).decoded()
      all += page.items
      if page.items.count < Self.pageSize { break }
    }
    // Un ajout entre deux lectures décale les pages : jamais deux fois le même appareil
    var known = Set<String>()
    return all.filter { known.insert($0.id).inserted }
  }

  /// `GET /v1/establishments/{id}/travel-fee-estimate`
  func travelFee(establishmentID: String, urgency: String) async throws(APIError) -> String {
    let query = [URLQueryItem(name: "urgency", value: urgency)]
    let estimate: TravelFeeEstimate = try await send(
      "GET", "v1/establishments/\(establishmentID)/travel-fee-estimate", query: query
    ).decoded()
    return money(estimate.cents, currency: estimate.currency)
  }

  /// Crée le brouillon ou, s'il existe déjà, le met à jour. Rend son identifiant.
  func saveDraft(
    _ draft: DraftBody, id: String?, establishmentID: String, key: String
  ) async throws(APIError) -> String {
    let saved: SavedDraft
    if let id {
      saved = try await send("PATCH", "v1/service-requests/\(id)", body: draft).decoded()
    } else {
      let path = "v1/establishments/\(establishmentID)/service-requests"
      saved = try await send("POST", path, body: draft, key: key).decoded()
    }
    return saved.id
  }

  /// `POST /v1/service-requests/{id}/attachments`
  func addPhoto(_ photo: UploadedFile, requestID: String) async throws(APIError) {
    let path = "v1/service-requests/\(requestID)/attachments"
    _ = try await send("POST", path, file: photo, key: photo.key)
  }

  /// Joint une vidéo déposée ; elle est ensuite convertie en quelques minutes.
  func attach(videoID: String, requestID: String, key: String) async throws(APIError) {
    let path = "v1/service-requests/\(requestID)/videos/\(videoID)/complete"
    _ = try await send("POST", path, key: key)
  }

  /// `POST /v1/service-requests/{id}/submit` : la recherche d'un technicien commence
  func submit(requestID: String, key: String) async throws(APIError) {
    _ = try await send("POST", "v1/service-requests/\(requestID)/submit", key: key)
  }
}

public struct Establishment: Decodable, Equatable, Hashable, Identifiable, Sendable {
  public let id: String
  public let name: String
  let archivedAt: String?

  enum CodingKeys: String, CodingKey {
    case id, name
    case archivedAt = "archived_at"
  }
}

/// Équipement d'un établissement (`EquipmentDto`).
public struct Equipment: Decodable, Equatable, Identifiable, Sendable {
  struct Named: Decodable, Equatable, Sendable { let name: String }

  public let id: String
  public let name: String
  let thermalClass: String
  let brand: Named?
  let customBrand: String?
  let model: String?
  let location: String?

  /// De quoi reconnaître deux appareils du même nom : marque, modèle, emplacement.
  public var detail: String? {
    let parts = [brand?.name ?? customBrand, model, location].compactMap(\.self)
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }

  enum CodingKeys: String, CodingKey {
    case id, brand, model
    case name = "display_name"
    case thermalClass = "thermal_class"
    case customBrand = "custom_brand_name"
    case location = "location_in_establishment"
  }
}

struct DraftBody: Encodable, Sendable {
  let equipmentID: String
  let urgency: String
  /// Toujours écrite, même absente : repasser d'une demande planifiée à une demande normale efface la date
  let scheduledFor: Date?
  let description: String

  func encode(to encoder: any Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(equipmentID, forKey: .equipmentID)
    try container.encode(urgency, forKey: .urgency)
    try container.encode(scheduledFor?.formatted(.iso8601), forKey: .scheduledFor)
    try container.encode(description, forKey: .description)
  }

  enum CodingKeys: String, CodingKey {
    case urgency, description
    case equipmentID = "equipment_id"
    case scheduledFor = "scheduled_for"
  }
}

private struct SavedDraft: Decodable { let id: String }

private struct TravelFeeEstimate: Decodable {
  let cents: Int
  let currency: String?

  enum CodingKeys: String, CodingKey {
    case cents = "travel_fee_cents"
    case currency
  }
}

extension [Establishment] {
  /// Nom du choix en cours, pour une liste déroulante.
  public func name(of id: String?) -> String {
    first { $0.id == id }?.name ?? "Choisir"
  }
}
