import Foundation

/// Espace technicien : présence, propositions et missions (apps/api/src/modules/technicians, dispatch).
extension APIClient {
  /// `POST /v1/me/technician-profile/presence` : l'application est ouverte ; rend l'état en ligne
  func reportPresence() async throws(APIError) -> OnlineStatus {
    try await send("POST", "v1/me/technician-profile/presence").decoded()
  }

  /// `PUT /v1/me/technician-profile/online-status`
  func set(online: Bool) async throws(APIError) -> OnlineStatus {
    let path = "v1/me/technician-profile/online-status"
    return try await send("PUT", path, body: ["online": online]).decoded()
  }

  /// `GET /v1/me/offers`
  func offers(
    _ status: OfferStatus, limit: Int, offset: Int
  ) async throws(APIError) -> Page<Offer> {
    let query = [
      URLQueryItem(name: "status", value: status.rawValue),
      URLQueryItem(name: "limit", value: String(limit)),
      URLQueryItem(name: "offset", value: String(offset)),
    ]
    return try await send("GET", "v1/me/offers", query: query).decoded()
  }

  /// `GET /v1/offers/{id}`
  func offer(id: String) async throws(APIError) -> Offer {
    try await send("GET", "v1/offers/\(id)").decoded()
  }

  /// `POST /v1/offers/{id}/accept` : le premier technicien qui accepte obtient la demande
  func accept(offerID: String, key: String) async throws(APIError) -> Offer {
    try await send("POST", "v1/offers/\(offerID)/accept", key: key).decoded()
  }

  /// `POST /v1/offers/{id}/decline`
  func decline(offerID: String) async throws(APIError) {
    _ = try await send("POST", "v1/offers/\(offerID)/decline")
  }

  /// `GET /v1/me/assignments` : missions en cours
  func missions() async throws(APIError) -> [Mission] {
    let page: Page<Mission> = try await send("GET", "v1/me/assignments").decoded()
    return page.items
  }

  /// `GET /v1/assignments/{id}` : une mission terminée ou retirée répond 404
  func mission(id: String) async throws(APIError) -> Mission {
    try await send("GET", "v1/assignments/\(id)").decoded()
  }

  /// `POST /v1/assignments/{id}/start-travel`. Sans position, l'API estime le trajet depuis l'adresse de départ.
  func startTravel(missionID: String, from position: Position?) async throws(APIError) -> Mission {
    try await send(
      "POST", "v1/assignments/\(missionID)/start-travel", body: TravelUpdate(position: position)
    ).decoded()
  }

  /// `POST /v1/assignments/{id}/confirm-on-the-way`
  func confirmOnTheWay(missionID: String, from position: Position?) async throws(APIError)
    -> Mission
  {
    let path = "v1/assignments/\(missionID)/confirm-on-the-way"
    return try await send("POST", path, body: TravelUpdate(position: position)).decoded()
  }

  /// `POST /v1/assignments/{id}/arrival-code` : code donné par le client sur place
  func confirmArrival(missionID: String, code: String) async throws(APIError) -> Mission {
    let path = "v1/assignments/\(missionID)/arrival-code"
    return try await send("POST", path, body: ["code": code]).decoded()
  }

  /// `POST /v1/assignments/{id}/positions` : pendant le trajet seulement
  func send(position: Position, missionID: String) async throws(APIError) -> Mission {
    try await send("POST", "v1/assignments/\(missionID)/positions", body: position).decoded()
  }

  /// `GET /v1/assignments/{id}/diagnosis` ; `nil` tant que le rapport n'est pas envoyé
  func diagnosis(missionID: String) async throws(APIError) -> Diagnosis? {
    try await ifFound("v1/assignments/\(missionID)/diagnosis")
  }

  /// `GET /v1/assignments/{id}/quote` ; `nil` tant que le devis n'est pas envoyé
  func quote(missionID: String) async throws(APIError) -> Quote? {
    try await ifFound("v1/assignments/\(missionID)/quote")
  }

  /// `POST /v1/assignments/{id}/diagnosis` : une seule fois
  func report(
    missionID: String, isCauseIdentified: Bool, findings: String
  ) async throws(APIError) {
    let body = Report(isCauseIdentified: isCauseIdentified, findings: findings)
    _ = try await send("POST", "v1/assignments/\(missionID)/diagnosis", body: body)
  }

  /// `POST /v1/assignments/{id}/quote` ou `quote/revise` : engage un prix et lance le délai de choix du client
  func send(quote: QuoteInput, missionID: String, revising: Bool) async throws(APIError) {
    let path = "v1/assignments/\(missionID)/quote\(revising ? "/revise" : "")"
    _ = try await send("POST", path, body: quote)
  }

  /// `POST /v1/assignments/{id}/quote/slots` : le client a choisi de planifier
  func propose(slots: [Period], missionID: String) async throws(APIError) {
    _ = try await send("POST", "v1/assignments/\(missionID)/quote/slots", body: ["slots": slots])
  }

  /// `POST /v1/assignments/{id}/quote/accept-slot` : refusé si le client en a proposé un autre entre-temps
  func accept(slot: Period, missionID: String) async throws(APIError) {
    _ = try await send("POST", "v1/assignments/\(missionID)/quote/accept-slot", body: slot)
  }

  /// `POST /v1/assignments/{id}/withdraw` : la demande est reproposée aux autres techniciens
  func withdraw(missionID: String) async throws(APIError) {
    _ = try await send("POST", "v1/assignments/\(missionID)/withdraw")
  }
}

private struct TravelUpdate: Encodable, Sendable { let position: Position? }

private struct Report: Encodable, Sendable {
  let isCauseIdentified: Bool
  let findings: String

  enum CodingKeys: String, CodingKey {
    case findings
    case isCauseIdentified = "cause_identified"
  }
}
