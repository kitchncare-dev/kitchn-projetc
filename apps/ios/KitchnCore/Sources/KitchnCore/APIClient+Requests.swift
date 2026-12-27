import Foundation

/// Demandes d'intervention du restaurateur (apps/api/src/modules/requests, interventions).
extension APIClient {
  /// `GET /v1/organizations/{id}/service-requests`
  func serviceRequests(
    organizationID: String, view: RequestList.View, limit: Int, offset: Int
  ) async throws(APIError) -> Page<ServiceRequest> {
    let query = [
      view.filter,
      URLQueryItem(name: "limit", value: String(limit)),
      URLQueryItem(name: "offset", value: String(offset)),
    ]
    let path = "v1/organizations/\(organizationID)/service-requests"
    return try await send("GET", path, query: query).decoded()
  }

  /// La fiche, l'historique des statuts et, si un technicien est attribué, le code de démarrage.
  /// Sans la fiche, rien à montrer ; le reste peut manquer.
  func tracking(requestID: String) async throws(APIError) -> RequestTracking {
    let path = "v1/service-requests/\(requestID)"
    async let changes = statusHistory(path)
    let reply = try await send("GET", path)
    let request: ServiceRequest = try reply.decoded()
    let details: RequestDetails = try reply.decoded()

    var code: StartCode?
    var isCodeUnavailable = false
    if details.assignment != nil {
      do throws(APIError) {
        let answer: StartCodeAnswer = try await send("GET", "\(path)/start-code").decoded()
        code = answer.startCode
      } catch {
        isCodeUnavailable = true
      }
    }
    return RequestTracking(
      request: request, details: details,
      steps: RequestStep.steps(request: request, details: details, history: await changes),
      startCode: code, isStartCodeUnavailable: isCodeUnavailable)
  }

  private func statusHistory(_ path: String) async -> [StatusChange] {
    (try? await send("GET", "\(path)/status-history").decoded()) ?? []
  }
}

private struct StartCodeAnswer: Decodable {
  let startCode: StartCode?

  enum CodingKeys: String, CodingKey { case startCode = "start_code" }
}
