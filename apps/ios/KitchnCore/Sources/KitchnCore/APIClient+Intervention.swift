import Foundation

/// Intervention du technicien et missions terminées (apps/api/src/modules/interventions).
extension APIClient {
  /// `GET /v1/assignments/{id}/intervention` ; `nil` tant qu'elle n'a pas démarré
  func intervention(missionID: String) async throws(APIError) -> InterventionReport? {
    try await ifFound("v1/assignments/\(missionID)/intervention")
  }

  /// `POST /v1/assignments/{id}/intervention` ; `code` seulement pour une réparation planifiée
  func startIntervention(
    missionID: String, code: String?
  ) async throws(APIError) -> InterventionReport {
    let body = code.map { ["start_code": $0] } ?? [:]
    return try await send("POST", "v1/assignments/\(missionID)/intervention", body: body).decoded()
  }

  /// `PUT /v1/assignments/{id}/intervention/report` : remplace le précédent
  func save(intervention: InterventionInput, missionID: String) async throws(APIError) {
    let path = "v1/assignments/\(missionID)/intervention/report"
    _ = try await send("PUT", path, body: intervention)
  }

  /// `POST /v1/assignments/{id}/intervention/complete` : clôture la demande et prévient le client
  func completeIntervention(missionID: String, key: String) async throws(APIError) {
    _ = try await send("POST", "v1/assignments/\(missionID)/intervention/complete", key: key)
  }

  /// `POST /v1/assignments/{id}/intervention/photos`
  func add(
    photo: UploadedFile, kind: PhotoKind, missionID: String
  ) async throws(APIError) -> InterventionReport {
    let path = "v1/assignments/\(missionID)/intervention/photos"
    return try await send(
      "POST", path, file: photo.with(field: "kind", kind.rawValue), key: photo.key
    ).decoded()
  }

  /// `POST /v1/assignments/{id}/intervention/photos/{photoId}/remove`
  func remove(photoID: String, missionID: String) async throws(APIError) -> InterventionReport {
    let path = "v1/assignments/\(missionID)/intervention/photos/\(photoID)/remove"
    return try await send("POST", path).decoded()
  }

  /// `POST /v1/assignments/{id}/close` : clôture avec le seul rapport
  func close(missionID: String, key: String) async throws(APIError) {
    _ = try await send("POST", "v1/assignments/\(missionID)/close", key: key)
  }

  /// `GET /v1/me/interventions`, la plus récente d'abord
  func pastMissions(limit: Int, offset: Int) async throws(APIError) -> [PastMission] {
    let query = [
      URLQueryItem(name: "limit", value: String(limit)),
      URLQueryItem(name: "offset", value: String(offset)),
    ]
    let page: Page<PastMission> = try await send(
      "GET", "v1/me/interventions", query: query
    ).decoded()
    return page.items
  }

  /// `GET /v1/assignments/{id}/review` ; `nil` si le client n'a pas noté
  func receivedReview(missionID: String) async throws(APIError) -> ReceivedReview? {
    let answer: ReviewAnswer? = try await ifFound("v1/assignments/\(missionID)/review")
    return answer?.review
  }

  /// `POST /v1/assignments/{id}/review/report` : une seule fois, l'administration décide
  func reportReview(missionID: String, reason: String?) async throws(APIError) -> ReceivedReview {
    let body = reason.map { ["reason": $0] } ?? [:]
    return try await send("POST", "v1/assignments/\(missionID)/review/report", body: body).decoded()
  }
}

private struct ReviewAnswer: Decodable, Sendable { let review: ReceivedReview? }
