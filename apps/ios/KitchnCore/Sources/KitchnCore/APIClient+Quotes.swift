import Foundation

/// Réponse de la personne à un devis. Chacune engage un prix ou prévient le technicien.
public enum QuoteDecision: Equatable, Sendable {
  /// Réparer maintenant : déplacement compris dans le total
  case accept
  /// Réparer plus tard : le déplacement du jour est dû
  case schedule
  case choose(slotID: String)
  case propose(SlotProposal)
  case refuse(reason: String)
}

/// Diagnostic et devis d'une demande (apps/api/src/modules/quotes).
extension APIClient {
  /// `GET /v1/service-requests/{id}/diagnosis` ; `nil` tant que le technicien ne l'a pas envoyé
  func diagnosis(requestID: String) async throws(APIError) -> Diagnosis? {
    try await ifFound("v1/service-requests/\(requestID)/diagnosis")
  }

  /// `GET /v1/service-requests/{id}/quote` ; `nil` tant que le technicien ne l'a pas envoyé
  func quote(requestID: String) async throws(APIError) -> Quote? {
    try await ifFound("v1/service-requests/\(requestID)/quote")
  }

  /// `POST /v1/quotes/{id}/…`. `key` ne sert qu'à l'acceptation, seule route qui la lit.
  func answer(quoteID: String, _ decision: QuoteDecision, key: String) async throws(APIError) {
    let path = "v1/quotes/\(quoteID)"
    switch decision {
    case .accept: _ = try await send("POST", "\(path)/accept", key: key)
    case .schedule: _ = try await send("POST", "\(path)/schedule")
    case .choose(let slotID):
      _ = try await send("POST", "\(path)/choose-slot", body: ["slot_id": slotID])
    case .propose(let slot):
      _ = try await send("POST", "\(path)/propose-slot", body: slot.period)
    case .refuse(let reason):
      _ = try await send("POST", "\(path)/refuse", body: Self.reasonBody(reason))
    }
  }

  /// Motif facultatif : absent plutôt que vide
  static func reasonBody(_ reason: String) -> [String: String] {
    let reason = reason.trimmingCharacters(in: .whitespacesAndNewlines)
    return reason.isEmpty ? [:] : ["reason": reason]
  }

  /// `nil` si rien n'existe encore, ou rien que la personne puisse voir
  func ifFound<Value: Decodable>(_ path: String) async throws(APIError) -> Value? {
    do throws(APIError) {
      return try await send("GET", path).decoded()
    } catch {
      if case .refused(403, _, _) = error { return nil }
      if case .refused(404, _, _) = error { return nil }
      throw error
    }
  }
}
