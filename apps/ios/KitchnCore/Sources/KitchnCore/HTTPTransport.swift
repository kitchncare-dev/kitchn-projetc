import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Envoie une requête. Les tests en donnent une version simulée : aucun test n'appelle le réseau.
public protocol HTTPTransport: Sendable {
  func send(_ request: URLRequest) async throws -> (body: Data, status: Int)
}

public struct URLSessionTransport: HTTPTransport {
  /// Sans cache ni cookie sur le disque : les réponses contiennent des données personnelles.
  private let session = URLSession(configuration: .ephemeral)

  public init() {}

  public func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
    let (body, response) = try await session.data(for: request)
    guard let response = response as? HTTPURLResponse else { throw APIError.unreadable }
    return (body, response.statusCode)
  }
}
