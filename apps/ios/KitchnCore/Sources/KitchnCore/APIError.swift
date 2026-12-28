import Foundation

/// Échec d'un appel à l'API, avec de quoi dire à la personne ce qui s'est passé et quoi faire.
public enum APIError: Error, Equatable {
  /// Pas de réponse : téléphone hors ligne, délai dépassé, service arrêté
  case unreachable
  /// Refus de l'API : `code` se teste, `message` est en français et peut s'afficher
  case refused(status: Int, code: String, message: String)
  /// Réponse que l'application ne comprend pas
  case unreadable
  /// Session fermée ou expirée : il faut se reconnecter
  case sessionEnded

  /// Refus qu'un nouvel essai à l'identique ne lèvera pas ; faux pour une panne passagère.
  var isFinal: Bool {
    if case .refused(let status, _, _) = self { status < 500 && status != 429 } else { false }
  }

  /// Message à afficher tel quel.
  public var message: String {
    switch self {
    case .unreachable: "Vérifiez votre connexion, puis réessayez."
    case .refused(429, _, _): "Trop de tentatives. Patientez quelques minutes, puis réessayez."
    case .refused(let status, _, let message) where status < 500: message
    case .refused, .unreadable:
      "Le service ne répond pas pour le moment. Réessayez dans quelques instants."
    case .sessionEnded: "Votre session a expiré. Connectez-vous de nouveau."
    }
  }
}

/// Format d'erreur unique de l'API (docs/architecture/api.md)
struct APIErrorBody: Decodable {
  let detail: String
  let code: String
}
