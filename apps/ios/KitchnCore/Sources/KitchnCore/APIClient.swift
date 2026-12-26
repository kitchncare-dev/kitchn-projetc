import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Seul point d'accès à l'API.
public struct APIClient: Sendable {
  private let baseURL: URL
  private let transport: any HTTPTransport

  public init(baseURL: URL, transport: any HTTPTransport = URLSessionTransport()) {
    self.baseURL = baseURL
    self.transport = transport
  }

  /// `GET /version`
  public func version() async throws(APIError) -> APIVersion {
    try await get("version")
  }

  private func get<Response: Decodable>(_ path: String) async throws(APIError) -> Response {
    var request = URLRequest(url: baseURL.appending(path: path), timeoutInterval: 15)
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    return try await send(request)
  }

  private func send<Response: Decodable>(_ request: URLRequest) async throws(APIError) -> Response {
    let body: Data
    let status: Int
    do {
      (body, status) = try await transport.send(request)
    } catch let error as APIError {
      throw error
    } catch {
      throw .unreachable
    }

    let decoder = JSONDecoder()
    guard (200..<300).contains(status) else {
      guard let refusal = try? decoder.decode(APIErrorBody.self, from: body) else {
        throw .unreadable
      }
      throw .refused(status: status, code: refusal.code, message: refusal.detail)
    }
    guard let response = try? decoder.decode(Response.self, from: body) else { throw .unreadable }
    return response
  }
}
