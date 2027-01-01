import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Seul point d'accès à l'API. Une route : une fonction, dans une extension par domaine (`APIClient+Account.swift`).
public struct APIClient: Sendable {
  let session: Session
  private let http: HTTP

  public init(
    baseURL: URL, tokens: any RefreshTokenStore,
    transport: any HTTPTransport = URLSessionTransport()
  ) {
    let http = HTTP(baseURL: baseURL, transport: transport)
    self.http = http
    session = Session(store: tokens) { refreshToken in
      do throws(APIError) {
        let body = ["refresh_token": refreshToken]
        return .success(try await http.send("POST", "v1/auth/refresh", body: body).decoded())
      } catch {
        return .failure(error)
      }
    }
  }

  /// Appel sans session.
  func sendPublic(
    _ method: String, _ path: String, body: (any Encodable & Sendable)? = nil
  ) async throws(APIError) -> Reply {
    try await http.send(method, path, body: body)
  }

  /// Fichier désigné par un lien temporaire : ni jeton ni session.
  func fetch(_ url: URL) async throws(APIError) -> Data { try await http.fetch(url) }

  /// Dépôt d'un fichier à une adresse temporaire : ni jeton ni session.
  func upload(
    _ file: URL, type: String, to url: URL, progress: @escaping @Sendable (Double) -> Void
  ) async throws(APIError) {
    try await http.upload(file, type: type, to: url, progress: progress)
  }

  /// Appel de la personne connectée. Jeton refusé (session relue ou expirée entre-temps) : un seul nouvel essai.
  /// `key` (`Idempotency-Key`) : la même à chaque essai d'une action, pour qu'une réponse perdue ne la répète pas.
  /// `timeout` : pour une réponse plus longue à venir que d'habitude.
  func send(
    _ method: String, _ path: String, query: [URLQueryItem] = [],
    body: (any Encodable & Sendable)? = nil, file: UploadedFile? = nil, key: String? = nil,
    timeout: TimeInterval? = nil
  ) async throws(APIError) -> Reply {
    let token = try await session.accessToken()
    do throws(APIError) {
      return try await http.send(
        method, path, query: query, body: body, file: file, key: key, token: token,
        timeout: timeout)
    } catch {
      guard case .refused(401, _, _) = error else { throw error }
    }
    let renewed = try await session.accessToken(replacing: token)
    do throws(APIError) {
      return try await http.send(
        method, path, query: query, body: body, file: file, key: key, token: renewed,
        timeout: timeout)
    } catch {
      guard case .refused(401, _, _) = error else { throw error }
      await session.close()
      throw .sessionEnded
    }
  }
}

/// Réponse acceptée (2xx).
struct Reply: Sendable {
  let body: Data

  func decoded<Value: Decodable>(as type: Value.Type = Value.self) throws(APIError) -> Value {
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .custom(Self.date)
    guard let value = try? decoder.decode(Value.self, from: body) else { throw .unreadable }
    return value
  }

  /// Dates de l'API : ISO 8601, avec ou sans millisecondes.
  @Sendable private static func date(from decoder: any Decoder) throws -> Date {
    let text = try decoder.singleValueContainer().decode(String.self)
    let style = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
    return try (try? style.parse(text)) ?? Date.ISO8601FormatStyle().parse(text)
  }
}

private struct HTTP: Sendable {
  let baseURL: URL
  let transport: any HTTPTransport

  func fetch(_ url: URL) async throws(APIError) -> Data {
    guard let answer = try? await transport.send(URLRequest(url: url, timeoutInterval: 60)) else {
      throw .unreachable
    }
    guard answer.status == 200 else { throw .unreadable }
    return answer.body
  }

  func upload(
    _ file: URL, type: String, to url: URL, progress: @escaping @Sendable (Double) -> Void
  ) async throws(APIError) {
    // Une minute sans rien envoyer, et non une minute en tout
    var request = URLRequest(url: url, timeoutInterval: 60)
    request.httpMethod = "PUT"
    request.setValue(type, forHTTPHeaderField: "Content-Type")
    guard let answer = try? await transport.upload(request, file: file, progress: progress),
      (200..<300).contains(answer.status)
    else { throw .unreachable }
  }

  func send(
    _ method: String, _ path: String, query: [URLQueryItem] = [],
    body: (any Encodable & Sendable)? = nil, file: UploadedFile? = nil, key: String? = nil,
    token: String? = nil, timeout: TimeInterval? = nil
  ) async throws(APIError) -> Reply {
    var url = baseURL.appending(path: path)
    if !query.isEmpty { url.append(queryItems: query) }
    var request = URLRequest(url: url, timeoutInterval: timeout ?? (file == nil ? 15 : 60))
    request.httpMethod = method
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
    if let key { request.setValue(key, forHTTPHeaderField: "Idempotency-Key") }

    let answer: (body: Data, status: Int)
    do {
      if let body {
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
      }
      if let file {
        let form = file.multipart(boundary: "kitchn-\(UUID().uuidString)")
        request.setValue(form.type, forHTTPHeaderField: "Content-Type")
        request.httpBody = form.body
      }
      answer = try await transport.send(request)
    } catch let error as APIError {
      throw error
    } catch {
      throw .unreachable
    }
    guard (200..<300).contains(answer.status) else {
      guard let refusal = try? JSONDecoder().decode(APIErrorBody.self, from: answer.body) else {
        throw .unreadable
      }
      throw .refused(status: answer.status, code: refusal.code, message: refusal.detail)
    }
    return Reply(body: answer.body)
  }
}
