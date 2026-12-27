import Foundation

/// Jetons d'une session (`TokensDto`).
struct Tokens: Decodable, Sendable {
  let accessToken: String
  let refreshToken: String
  let expiresIn: Int

  enum CodingKeys: String, CodingKey {
    case accessToken = "access_token"
    case refreshToken = "refresh_token"
    case expiresIn = "expires_in"
  }
}

/// Où garder le jeton de renouvellement entre deux ouvertures de l'application : le trousseau, ou la mémoire en test.
public protocol RefreshTokenStore: Sendable {
  func read() -> String?
  func save(_ token: String)
  func delete()
}
