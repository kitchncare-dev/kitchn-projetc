import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Messagerie et médias")
struct ConversationTests {
  private static let messages = "v1/service-requests/r1/messages"
  private static let list = "GET \(messages)"
  private static let post = "POST \(messages)"

  private let server = FakeServer()

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on("POST \(Self.messages)/read", .init(status: 204))
    await server.on("GET v1/me/media-capabilities", Sample.capabilities)
    return AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
  }

  private func screen(_ answers: FakeServer.Answer...) async throws -> ConversationScreen {
    await server.on(Self.list, answers: answers)
    let screen = ConversationScreen(session: try await session(), requestID: "r1")
    await screen.refresh()
    return screen
  }

  private func last(_ route: String) async throws -> URLRequest {
    let index = try #require(await server.calls.lastIndex(of: route))
    return await server.requests[index]
  }

  // MARK: Lecture

  @Test("ouverture : ordre, auteurs regroupés, repère au premier non lu, lecture signalée")
  func opening() async throws {
    let screen = try await screen(
      Sample.conversation(
        [
          Sample.message("m1", at: "14:00", mine: true),
          Sample.message("m2", at: "14:01", mine: true),
          Sample.message("m3", at: "14:02", side: "TECHNICIAN"),
          Sample.message("m4", at: "14:03", side: "TECHNICIAN"),
        ], unread: 1, total: 320))
    #expect(screen.rows.map(\.isOurs) == [true, true, false, false])
    #expect(screen.rows.map { $0.header != nil } == [true, false, true, true])
    #expect(screen.rows[0].header?.hasPrefix("Vous · ") == true)
    #expect(screen.rows.map(\.isFirstUnread) == [false, false, false, true])
    #expect(screen.hiddenCount == 316)
    #expect(screen.canSend)
    #expect(await server.count("POST \(Self.messages)/read") == 1)
  }

  @Test("relecture : seulement la suite, sans doublon ; un message retiré disparaît")
  func incremental() async throws {
    let screen = try await screen(
      Sample.conversation([
        Sample.message("m1", at: "14:00", side: "TECHNICIAN"), Sample.message("m2", at: "14:01"),
      ]),
      Sample.conversation(
        [
          Sample.message("m2", at: "14:01"),
          Sample.message("m3", at: "14:02", side: "TECHNICIAN"),
        ], withdrawn: ["m1"], unread: 1))
    await screen.refresh()
    #expect(try await last(Self.list).url?.query == "after=m2")
    #expect(screen.rows.map(\.id) == ["m2", "m3"])
    #expect(screen.rows.allSatisfy { !$0.isFirstUnread }, "le repère ne vient qu'à l'ouverture")
  }

  @Test("coupure : on peut réessayer, puis les messages déjà lus restent, avec un avertissement")
  func offline() async throws {
    await server.cutNetwork()
    let screen = try await screen(Sample.conversation([Sample.message("m1", at: "14:00")]))
    #expect(screen.state == .failed(message: APIError.unreachable.message))
    await server.cutNetwork(false)
    await screen.refresh()
    #expect(screen.state == .loaded)
    await server.cutNetwork()
    await screen.refresh()
    #expect(screen.rows.count == 1)
    #expect(screen.warning == APIError.unreachable.message)
  }

  @Test("vidéo en préparation : la conversation est relue en entier")
  func preparingVideo() async throws {
    let screen = try await screen(
      Sample.conversation([Sample.message("m1", at: "14:00", media: "PROCESSING")]),
      Sample.conversation([Sample.message("m1", at: "14:00", media: "READY")]))
    #expect(screen.rows.first?.media?.state == .preparing)
    await screen.refresh()
    #expect(try await last(Self.list).url?.query == nil)
    #expect(screen.rows.first?.media?.state == .ready)
  }

  // MARK: Envoi

  @Test("échec puis nouvel essai : même clé, et le message n'apparaît qu'une fois")
  func retry() async throws {
    let screen = try await screen(Sample.conversation([]))
    await server.on(Self.post, .init(status: 201, body: Sample.message("m9", at: "14:05")))
    await server.cutNetwork()
    await screen.send(text: " Bonjour ")
    let failed = try #require(screen.rows.first)
    #expect(failed.status == .failed(message: APIError.unreachable.message))
    #expect(failed.text == "Bonjour")
    let key = try #require(try await last(Self.post).value(forHTTPHeaderField: "Idempotency-Key"))

    await server.cutNetwork(false)
    await screen.retry(failed.id)
    let sent = try await last(Self.post)
    #expect(sent.value(forHTTPHeaderField: "Idempotency-Key") == key)
    let body = try JSONDecoder().decode([String: String].self, from: try #require(sent.httpBody))
    #expect(body == ["body": "Bonjour"])
    #expect(screen.rows.map(\.id) == ["m9"])
    #expect(screen.rows.first?.status == .sent)
  }

  @Test(
    "coordonnées refusées : message de l'API, que l'on peut supprimer ; rien d'écrit, rien d'envoyé"
  )
  func refused() async throws {
    let screen = try await screen(Sample.conversation([]))
    await server.on(Self.post, .refusal(422, "message_contact_details", "Numéro refusé."))
    await screen.send(text: "06 12 34 56 78")
    let row = try #require(screen.rows.first)
    #expect(row.status == .failed(message: "Numéro refusé."))
    screen.discard(row.id)
    #expect(screen.rows.isEmpty)
    await screen.send(text: "  ")
    #expect(await server.count(Self.post) == 1)
  }

  @Test("message retenu : visible de son auteur, puis envoyé sous le même identifiant")
  func held() async throws {
    let screen = try await screen(
      Sample.conversation([]), Sample.conversation([Sample.message("m9", at: "14:05")]))
    await server.on(
      Self.post, .init(status: 201, body: Sample.message("m9", at: "14:05", held: true)))
    await screen.send(text: "34 56")
    #expect(screen.rows.map(\.status) == [.held])
    await screen.refresh()
    #expect(screen.rows.map(\.status) == [.sent])
  }

  @Test("photo avec un texte : les deux champs dans le même envoi")
  func photo() async throws {
    let screen = try await screen(Sample.conversation([]))
    await server.on(
      Self.post, .init(status: 201, body: Sample.message("m9", at: "14:05", media: "READY")))
    await screen.send(text: "La plaque", attachment: .photo(UploadedFile(jpeg: Data("image".utf8))))
    let body = String(decoding: try #require(try await last(Self.post).httpBody), as: UTF8.self)
    #expect(body.contains("name=\"body\"\r\n\r\nLa plaque\r\n--"))
    #expect(
      body.contains(
        "name=\"file\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\nimage\r\n--"))
  }

  // MARK: Vidéos

  @Test("vidéo : déposée au stockage sans le jeton ; un nouvel essai ne la redépose pas")
  func video() async throws {
    let screen = try await screen(Sample.conversation([]))
    await server.on(
      "POST \(Self.messages)/videos",
      .init(
        status: 201,
        body: #"{"upload_id": "f1", "upload_url": "https://stockage.example.com/depot"}"#))
    await server.on("PUT depot", .init())
    let complete = "POST \(Self.messages)/videos/f1/complete"
    await server.on(
      complete, .init(status: 503),
      .init(status: 201, body: Sample.message("m9", at: "14:05", media: "PENDING")))

    await screen.send(text: "Le bruit", attachment: .video(try Sample.clip()))
    let failed = try #require(screen.rows.first)
    #expect(failed.status == .failed(message: APIError.unreadable.message))
    await screen.retry(failed.id)
    #expect(screen.rows.map(\.id) == ["m9"])
    #expect(screen.rows.first?.media?.state == .preparing)

    let announced = try #require(try await last("POST \(Self.messages)/videos").httpBody)
    let description = String(decoding: announced, as: UTF8.self)
    #expect(description.contains("quicktime") && description.contains("\"size_bytes\":5"))
    let deposit = try await last("PUT depot")
    #expect(deposit.value(forHTTPHeaderField: "Authorization") == nil)
    #expect(deposit.value(forHTTPHeaderField: "Content-Type") == "video/quicktime")
    #expect(await server.count("PUT depot") == 1)
    let keys = await server.requests.filter { $0.url?.path.hasSuffix("complete") == true }
      .map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
    #expect(keys == [failed.id, failed.id])
  }

  @Test("vidéo refusée à la fin de l'envoi : le nouvel essai repart de zéro")
  func refusedVideo() async throws {
    let screen = try await screen(Sample.conversation([]))
    await server.on(
      "POST \(Self.messages)/videos",
      .init(
        status: 201,
        body: #"{"upload_id": "f1", "upload_url": "https://stockage.example.com/depot"}"#))
    await server.on("PUT depot", .init(status: 403), .init())
    await server.on(
      "POST \(Self.messages)/videos/f1/complete", .refusal(409, "upload_missing", "Vidéo absente."))
    await screen.send(text: "", attachment: .video(try Sample.clip()))
    let id = try #require(screen.rows.first?.id)
    #expect(screen.rows.first?.status == .failed(message: APIError.unreachable.message))
    await screen.retry(id)
    #expect(screen.rows.first?.status == .failed(message: "Vidéo absente."))
    await screen.retry(id)
    #expect(await server.count("PUT depot") == 3)
  }

  @Test("vidéo trop longue : coupée, et annoncée ; trop lourde ou d'un autre format : refusée")
  func videoLimits() async throws {
    let limits = try #require(try await screen(Sample.conversation([])).videoLimits)
    let small = try Sample.clip()
    #expect(limits.shorteningNotice(lasting: 45.4) == nil)
    #expect(limits.shorteningNotice(lasting: nil) == nil)
    #expect(limits.shorteningNotice(lasting: 61)?.contains("45 premières secondes") == true)
    #expect(limits.refusal(of: small) == nil)
    let tight = VideoLimits(isEnabled: true, maximumDuration: 45, maximumSize: 4)
    #expect(tight.refusal(of: small)?.contains("trop lourde") == true)
    #expect(UploadedVideo(copying: URL(filePath: "/tmp/clip.avi")) == nil)
  }

  @Test("copie d'une vidéo effacée du téléphone dès que plus rien ne s'en sert")
  func videoCleanup() throws {
    var kept: UploadedVideo? = try Sample.clip()
    let path = try #require(kept?.url.path)
    #expect(FileManager.default.fileExists(atPath: path))
    kept = nil
    #expect(!FileManager.default.fileExists(atPath: path))
  }

  @Test("vidéos indisponibles sur le serveur : photos seulement")
  func videosDisabled() async throws {
    let session = try await session()
    await server.on(
      "GET v1/me/media-capabilities",
      .init(body: #"{"video": {"enabled": false, "max_duration_s": 45, "max_bytes": 1}}"#))
    await server.on(Self.list, Sample.conversation([]))
    let screen = ConversationScreen(session: session, requestID: "r1")
    await screen.refresh()
    #expect(screen.canSend && screen.videoLimits == nil)
  }

  // MARK: Médias

  @Test("média : lien temporaire suivi sans le jeton, puis gardé en mémoire")
  func download() async throws {
    let media = Media(path: "\(Self.messages)/m1/photo", type: "image/jpeg", state: .ready)
    await server.on(
      "GET \(media.path)", .init(body: #"{"url": "https://stockage.example.com/objet?sig=1"}"#))
    await server.on("GET objet", .init(body: "image"))
    let library = MediaLibrary(session: try await session())
    #expect(try await library.data(media) == Data("image".utf8))
    let request = try await last("GET objet")
    #expect(request.url?.absoluteString == "https://stockage.example.com/objet?sig=1")
    #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
    #expect(try await library.data(media) == Data("image".utf8))
    #expect(await server.count("GET objet") == 1)
    _ = try await library.data(media, poster: true)
    #expect(try await last("GET \(media.path)").url?.query == "variant=poster")
  }
}

extension Sample {
  static let capabilities = FakeServer.Answer(
    body: #"{"video": {"enabled": true, "max_duration_s": 45, "max_bytes": 1048576}}"#)

  static func clip(_ name: String = "clip.MOV") throws -> UploadedVideo {
    let source = FileManager.default.temporaryDirectory.appending(path: "\(UUID())-\(name)")
    try Data("video".utf8).write(to: source)
    defer { try? FileManager.default.removeItem(at: source) }
    return try #require(UploadedVideo(copying: source))
  }

  static func unread(_ count: Int) -> FakeServer.Answer {
    .init(body: #"{"unread_count": \#(count)}"#)
  }

  static func message(
    _ id: String, at time: String, side: String = "CUSTOMER", mine: Bool = false,
    media: String? = nil, held: Bool = false
  ) -> String {
    let file = media.map {
      #"{"original_name": "v.mp4", "mime_type": "video/mp4", "expired": false, "status": "\#($0)"}"#
    }
    return """
      {"id": "\(id)", "assignment_id": "a1", "author_side": "\(side)", "author_first_name": "Camille",
       "mine": \(mine), "body": "Bonjour", "photo": \(file ?? "null"),
       "created_at": "2026-12-24T\(time):00.000Z",
       "held_until": \(held ? #""2026-12-24T14:06:00.000Z""# : "null")}
      """
  }

  static func conversation(
    _ messages: [String], withdrawn: [String] = [], unread: Int = 0, total: Int? = nil
  ) -> FakeServer.Answer {
    .init(
      body: """
        {"open": true, "allowed_actions": ["send_message"], "held": [],
         "items": [\(messages.joined(separator: ","))],
         "withdrawn": [\(withdrawn.map { "\"\($0)\"" }.joined(separator: ","))],
         "total": \(total ?? messages.count), "unread_count": \(unread)}
        """)
  }
}
