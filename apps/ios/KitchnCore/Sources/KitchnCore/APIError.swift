import Foundation

/// Échec d'un appel à l'API, avec de quoi dire à la personne ce qui s'est passé et quoi faire.
public enum APIError: Error, Equatable {
  /// Pas de réponse : téléphone hors ligne, délai dépassé, service arrêté
  case unreachable
  /// Refus de l'API : `code` se teste, `message` est en français et peut s'afficher
  case refused(status: Int, code: String, message: String)
  /// Réponse que l'application ne comprend pas
  case unreadable
}

/// Format d'erreur unique de l'API (docs/architecture/api.md)
struct APIErrorBody: Decodable {
  let detail: String
  let code: String
}
