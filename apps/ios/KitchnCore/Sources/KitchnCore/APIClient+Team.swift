import Foundation

/// Équipe d'une société de réparation ou d'un CHR (apps/api/src/modules/technicians).
extension APIClient {
  /// `GET /v1/organizations/{id}/technicians`, le propriétaire d'abord
  func team(_ organizationID: String) async throws(APIError) -> [TeamMember] {
    let page: Page<TeamMember> = try await send(
      "GET", "v1/organizations/\(organizationID)/technicians"
    ).decoded()
    return page.items
  }

  /// `POST /v1/organizations/{id}/technicians`. Sans clé : la réponse porte un mot de passe, jamais enregistré
  func add(member: TeamMemberInput, to organizationID: String) async throws(APIError) -> Credentials
  {
    try await send("POST", "v1/organizations/\(organizationID)/technicians", body: member).decoded()
  }

  /// `POST /v1/organizations/{id}/technicians/{profileId}/temporary-password`
  func renewPassword(
    memberID: String, organizationID: String
  ) async throws(APIError) -> Credentials {
    let path = "v1/organizations/\(organizationID)/technicians/\(memberID)/temporary-password"
    return try await send("POST", path).decoded()
  }

  /// `POST /v1/organizations/{id}/technicians/{profileId}/remove`
  func remove(memberID: String, organizationID: String) async throws(APIError) {
    let path = "v1/organizations/\(organizationID)/technicians/\(memberID)/remove"
    _ = try await send("POST", path)
  }
}
