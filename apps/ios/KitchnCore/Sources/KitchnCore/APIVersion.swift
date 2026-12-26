/// Réponse de `GET /version` (apps/api/src/health/health.controller.ts)
public struct APIVersion: Decodable, Equatable, Sendable {
  public let version: String

  public init(version: String) {
    self.version = version
  }
}
