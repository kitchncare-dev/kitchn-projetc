import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Envoie une requête. Les tests en donnent une version simulée : aucun test n'appelle le réseau.
public protocol HTTPTransport: Sendable {
  func send(_ request: URLRequest) async throws -> (body: Data, status: Int)
  /// Envoie un fichier sans le charger en mémoire ; `progress` va de 0 à 1.
  func upload(
    _ request: URLRequest, file: URL, progress: @escaping @Sendable (Double) -> Void
  ) async throws -> (body: Data, status: Int)
}

extension HTTPTransport {
  /// Versions simulées : le fichier n'est pas lu.
  public func upload(
    _ request: URLRequest, file: URL, progress: @escaping @Sendable (Double) -> Void
  ) async throws -> (body: Data, status: Int) {
    progress(1)
    return try await send(request)
  }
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

  public func upload(
    _ request: URLRequest, file: URL, progress: @escaping @Sendable (Double) -> Void
  ) async throws -> (body: Data, status: Int) {
    let (body, response) = try await session.upload(
      for: request, fromFile: file, delegate: UploadProgress(report: progress))
    guard let response = response as? HTTPURLResponse else { throw APIError.unreadable }
    return (body, response.statusCode)
  }
}

private final class UploadProgress: NSObject, URLSessionTaskDelegate {
  private let report: @Sendable (Double) -> Void

  init(report: @escaping @Sendable (Double) -> Void) { self.report = report }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64,
    totalBytesSent: Int64, totalBytesExpectedToSend: Int64
  ) {
    guard totalBytesExpectedToSend > 0 else { return }
    report(Double(totalBytesSent) / Double(totalBytesExpectedToSend))
  }
}
