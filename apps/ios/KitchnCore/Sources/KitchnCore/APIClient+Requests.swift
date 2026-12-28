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

  /// La fiche, l'historique des statuts et, si un technicien est attribué, le code, le diagnostic, le devis et la fin
  /// de l'intervention.
  /// Sans la fiche, rien à montrer ; le reste peut manquer. Un devis déjà lu (`previous`) reste alors affiché.
  func tracking(
    requestID: String, previous: RequestTracking? = nil
  ) async throws(APIError) -> RequestTracking {
    let path = "v1/service-requests/\(requestID)"
    async let changes = statusHistory(path)
    let reply = try await send("GET", path)
    let request: ServiceRequest = try reply.decoded()
    let details: RequestDetails = try reply.decoded()

    var code: StartCode?
    var isCodeUnavailable = false
    var diagnosis: Diagnosis?
    var quote: Quote?
    var isQuoteUnavailable = false
    if details.assignment != nil {
      async let report = self.diagnosis(requestID: requestID)
      async let offer = self.quote(requestID: requestID)
      do throws(APIError) {
        let answer: StartCodeAnswer = try await send("GET", "\(path)/start-code").decoded()
        code = answer.startCode
      } catch {
        isCodeUnavailable = true
      }
      do {
        diagnosis = try await report
        quote = try await offer
      } catch {
        diagnosis = previous?.diagnosis
        quote = previous?.quote
        isQuoteUnavailable = true
      }
    }
    async let unread = details.assignment == nil ? nil : unreadMessages(requestID: requestID)
    var closing: Closing?
    if details.assignment != nil, [.inProgress, .completed].contains(request.status) {
      closing = await self.closing(
        requestID: requestID, isCompleted: request.status == .completed,
        previous: previous?.closing)
    }
    var relaunchFee: String?
    if request.allows(.relaunch) {
      relaunchFee = try? await travelFee(
        establishmentID: request.establishment.id, urgency: request.urgency)
    }
    return RequestTracking(
      request: request, details: details,
      steps: RequestStep.steps(
        request: request, details: details, history: await changes, diagnosis: diagnosis,
        quote: quote),
      startCode: code, isStartCodeUnavailable: isCodeUnavailable,
      relaunchFee: relaunchFee, diagnosis: diagnosis, quote: quote,
      isQuoteUnavailable: isQuoteUnavailable, closing: closing,
      unreadMessages: await unread)
  }

  /// `POST /v1/service-requests/{id}/cancel`
  func cancel(requestID: String, reason: String) async throws(APIError) {
    let path = "v1/service-requests/\(requestID)/cancel"
    _ = try await send("POST", path, body: Self.reasonBody(reason))
  }

  /// `POST /v1/service-requests/{id}/relaunch` : nouvelle recherche, frais recalculés
  func relaunch(requestID: String, key: String) async throws(APIError) {
    _ = try await send("POST", "v1/service-requests/\(requestID)/relaunch", key: key)
  }

  /// `POST /v1/service-requests/{id}/price-increase/accept` ou `decline`
  func answerPriceIncrease(requestID: String, accept: Bool) async throws(APIError) {
    let answer = accept ? "accept" : "decline"
    _ = try await send("POST", "v1/service-requests/\(requestID)/price-increase/\(answer)")
  }

  /// `DELETE /v1/service-requests/{id}` : brouillon ou demande sans technicien
  func delete(requestID: String) async throws(APIError) {
    _ = try await send("DELETE", "v1/service-requests/\(requestID)")
  }

  private func statusHistory(_ path: String) async -> [StatusChange] {
    (try? await send("GET", "\(path)/status-history").decoded()) ?? []
  }
}

private struct StartCodeAnswer: Decodable {
  let startCode: StartCode?

  enum CodingKeys: String, CodingKey { case startCode = "start_code" }
}
