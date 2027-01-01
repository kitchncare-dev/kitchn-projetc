import Foundation

/// Équipements d'un restaurateur (apps/api/src/modules/equipment) et leurs caractéristiques (`catalog`).
/// La liste d'un établissement est dans `APIClient+NewRequest`.
extension APIClient {
  /// `GET /v1/equipment/{id}`
  func equipmentRecord(_ id: String) async throws(APIError) -> EquipmentRecord {
    try await send("GET", "v1/equipment/\(id)").decoded()
  }

  /// `PATCH /v1/equipment/{id}` ; refusé si la fiche a changé depuis la version lue
  func update(
    equipmentID id: String, with changes: EquipmentChanges
  ) async throws(APIError) -> EquipmentRecord {
    try await send("PATCH", "v1/equipment/\(id)", body: changes).decoded()
  }

  /// `POST /v1/equipment/{id}/archive` ou `/restore`
  func setArchived(_ isArchived: Bool, equipmentID id: String) async throws(APIError)
    -> EquipmentRecord
  {
    try await send("POST", "v1/equipment/\(id)/\(isArchived ? "archive" : "restore")").decoded()
  }

  /// `POST /v1/equipment/{id}/move` ; refusé si la fiche a changé depuis la version lue
  func move(_ equipment: EquipmentRecord, to libraryID: String) async throws(APIError)
    -> EquipmentRecord
  {
    try await send(
      "POST", "v1/equipment/\(equipment.id)/move",
      body: EquipmentMove(libraryID: libraryID, version: equipment.version)
    ).decoded()
  }

  /// `GET /v1/organizations/{id}/libraries` : celles des établissements accessibles à la personne
  func libraries(organizationID id: String) async throws(APIError) -> [EquipmentLibrary] {
    try await send("GET", "v1/organizations/\(id)/libraries").decoded()
  }

  /// `GET /v1/equipment/{id}/documents`
  func documents(equipmentID id: String) async throws(APIError) -> [EquipmentDocument] {
    try await send("GET", "v1/equipment/\(id)/documents").decoded()
  }

  /// `POST /v1/equipment/{id}/documents`
  func add(
    _ file: UploadedFile, as kind: EquipmentDocument.Kind, equipmentID id: String
  ) async throws(APIError) {
    _ = try await send(
      "POST", "v1/equipment/\(id)/documents", file: file.with(field: "kind", kind.rawValue),
      key: file.key)
  }

  /// `GET /v1/establishments/{id}/libraries`
  func libraries(establishmentID id: String) async throws(APIError) -> [EquipmentLibrary] {
    try await send("GET", "v1/establishments/\(id)/libraries").decoded()
  }

  /// `POST /v1/establishments/{id}/libraries`
  func createLibrary(
    named name: String, establishmentID id: String, key: String
  ) async throws(APIError) -> EquipmentLibrary {
    try await send("POST", "v1/establishments/\(id)/libraries", body: ["name": name], key: key)
      .decoded()
  }

  /// `POST /v1/libraries/{id}/equipment`, ou `/batch` pour plusieurs appareils identiques. Rend les fiches créées.
  func create(
    _ equipment: EquipmentInput, quantity: Int, libraryID: String, key: String
  ) async throws(APIError) -> [EquipmentReference] {
    let path = "v1/libraries/\(libraryID)/equipment"
    guard quantity > 1 else {
      return [try await send("POST", path, body: equipment, key: key).decoded()]
    }
    let batch = EquipmentBatch(
      common: equipment, items: Array(repeating: [:], count: quantity))
    return try await send("POST", "\(path)/batch", body: batch, key: key).decoded()
  }

  /// `GET /v1/catalog/equipment-types/{id}`
  func attributes(typeID id: String) async throws(APIError) -> [TypeAttribute] {
    let detail: TypeDetail = try await send("GET", "v1/catalog/equipment-types/\(id)").decoded()
    return detail.attributes
  }

  /// `GET /v1/catalog/brands`
  func brands(matching text: String, typeID: String?) async throws(APIError) -> [EquipmentBrand] {
    var query = [URLQueryItem(name: "q", value: text), URLQueryItem(name: "limit", value: "6")]
    if let typeID { query.append(URLQueryItem(name: "equipment_type_id", value: typeID)) }
    let page: Page<EquipmentBrand> =
      try await send("GET", "v1/catalog/brands", query: query).decoded()
    return page.items
  }
}

private struct TypeDetail: Decodable { let attributes: [TypeAttribute] }

/// Rangement d'un établissement (`LibraryDto`).
public struct EquipmentLibrary: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let name: String
  let establishmentName: String?

  /// « Le Zinc · Cuisine »
  public var place: String {
    [establishmentName, name].compactMap(\.self).joined(separator: " · ")
  }

  enum CodingKeys: String, CodingKey {
    case id, name
    case establishmentName = "establishment_name"
  }
}

private struct EquipmentMove: Encodable, Sendable {
  let libraryID: String
  let version: Int

  enum CodingKeys: String, CodingKey {
    case version
    case libraryID = "library_id"
  }
}

public struct EquipmentBrand: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let name: String
}

struct EquipmentReference: Decodable, Equatable, Sendable { let id: String }

/// `CreateEquipmentDto` : seuls les champs remplis partent.
struct EquipmentInput: Encodable, Equatable, Sendable {
  var typeID: String?
  var customType: String?
  var thermalClass: String?
  var name: String?
  var brandID: String?
  var customBrand: String?
  var model: String?
  var serialNumber: String?
  var power: Double?
  var location: String?
  var attributes: [String: AttributeValue]?
  var plateDetails: [PlateDetail]?

  enum CodingKeys: String, CodingKey {
    case name, model, attributes
    case typeID = "equipment_type_id"
    case customType = "custom_type_name"
    case thermalClass = "thermal_class"
    case brandID = "brand_id"
    case customBrand = "custom_brand_name"
    case serialNumber = "serial_number"
    case power = "power_kw"
    case location = "location_in_establishment"
    case plateDetails = "plate_details"
  }
}

private struct EquipmentBatch: Encodable, Sendable {
  let common: EquipmentInput
  let items: [[String: String]]
}

/// `UpdateEquipmentDto` : un champ vidé part à `null`, pour être effacé.
struct EquipmentChanges: Encodable, Equatable, Sendable {
  /// Marque du catalogue, ou écrite par la personne
  struct Brand: Equatable, Sendable {
    let id: String?
    let custom: String?
  }

  let name: String?
  /// `nil` : pas changée, donc pas envoyée
  let brand: Brand?
  let model: String?
  let serialNumber: String?
  let power: Double?
  let location: String?
  let description: String?
  /// `nil` : pas changées, donc pas envoyées
  let plateDetails: [PlateDetail]?
  let version: Int

  func encode(to encoder: any Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(name, forKey: .name)
    if let brand {
      try container.encode(brand.id, forKey: .brandID)
      try container.encode(brand.custom, forKey: .customBrand)
    }
    try container.encode(model, forKey: .model)
    try container.encode(serialNumber, forKey: .serialNumber)
    try container.encode(power, forKey: .power)
    try container.encode(location, forKey: .location)
    try container.encode(description, forKey: .description)
    try container.encodeIfPresent(plateDetails, forKey: .plateDetails)
    try container.encode(version, forKey: .version)
  }

  enum CodingKeys: String, CodingKey {
    case name, model, description, version
    case brandID = "brand_id"
    case customBrand = "custom_brand_name"
    case serialNumber = "serial_number"
    case power = "power_kw"
    case location = "location_in_establishment"
    case plateDetails = "plate_details"
  }
}
