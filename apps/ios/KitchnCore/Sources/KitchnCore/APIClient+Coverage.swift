import Foundation

/// Compétences et zone du technicien (apps/api/src/modules/technicians), catalogue (`catalog`).
extension APIClient {
  private static let pageSize = 100

  /// `GET /v1/me/technician-profile/coverage`
  func skills() async throws(APIError) -> Skills {
    try await send("GET", "v1/me/technician-profile/coverage").decoded()
  }

  /// `GET /v1/me/technician-profile/coverage`
  func zone() async throws(APIError) -> Zone {
    try await send("GET", "v1/me/technician-profile/coverage").decoded()
  }

  /// `GET /v1/catalog/categories`
  func skillCategories() async throws(APIError) -> [SkillCategory] {
    try await send("GET", "v1/catalog/categories").decoded()
  }

  /// `GET /v1/catalog/equipment-types`, toutes les pages
  func skillTypes() async throws(APIError) -> [SkillType] {
    var types: [SkillType] = []
    while true {
      let query = [
        URLQueryItem(name: "limit", value: String(Self.pageSize)),
        URLQueryItem(name: "offset", value: String(types.count)),
      ]
      let page: Page<SkillType> = try await send(
        "GET", "v1/catalog/equipment-types", query: query
      ).decoded()
      types += page.items
      if page.items.count < Self.pageSize { return types }
    }
  }

  /// `PUT /v1/me/technician-profile/skills` : remplace les compétences précédentes
  func save(skills: SkillsInput) async throws(APIError) {
    _ = try await send("PUT", "v1/me/technician-profile/skills", body: skills)
  }

  /// `PUT /v1/me/technician-profile/service-area` : l'API localise l'adresse, ou la refuse
  func save(zone: ZoneInput) async throws(APIError) -> Zone {
    try await send("PUT", "v1/me/technician-profile/service-area", body: zone).decoded()
  }
}
