import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Fin de l'intervention")
struct ClosingTests {
  private static let request = "v1/service-requests/r1"

  private let server = FakeServer()

  private func screen(
    status: String = "COMPLETED", code: String = "null",
    price: [FakeServer.Answer] = [Sample.price],
    review: [FakeServer.Answer] = [Sample.toReview]
  ) async throws -> RequestScreen {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on(
      "GET \(Self.request)", Sample.request(status: status, assignment: Sample.assignment))
    await server.on("GET \(Self.request)/status-history", .init(body: "[]"))
    await server.on("GET \(Self.request)/start-code", .init(body: #"{"start_code": \#(code)}"#))
    await server.on("GET \(Self.request)/diagnosis", .refusal(404, "not_found"))
    await server.on("GET \(Self.request)/quote", .refusal(404, "not_found"))
    await server.on("GET \(Self.request)/intervention", Sample.report)
    await server.on("GET \(Self.request)/messages/unread-count", Sample.unread(0))
    await server.on("GET \(Self.request)/final-price", answers: price)
    await server.on("GET \(Self.request)/review", answers: review)
    let session = AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
    let screen = RequestScreen(session: session, requestID: "r1")
    await screen.refresh()
    return screen
  }

  private func tracking(_ screen: RequestScreen) throws -> RequestTracking {
    guard case .loaded(let tracking, _) = screen.state else {
      Issue.record("Suivi non chargé : \(screen.state)")
      throw APIError.unreadable
    }
    return tracking
  }

  private func closing(_ screen: RequestScreen) throws -> Closing {
    try #require(try tracking(screen).closing)
  }

  private func last(_ route: String) async throws -> URLRequest {
    let index = try #require(await server.calls.lastIndex(of: route))
    return await server.requests[index]
  }

  @Test("demande clôturée : prix de l'API, compte rendu, avis à donner")
  func completed() async throws {
    let screen = try await screen()
    #expect(try tracking(screen).photos(.before).map(\.state) == [.expired])
    #expect(
      try tracking(screen).photos(.after).map(\.path)
        == ["\(Self.request)/intervention/photos/p2/download"])
    let closing = try closing(screen)
    #expect(closing.finalPrice?.total.filter { !$0.isWhitespace } == "150,00€")
    #expect(closing.finalPrice?.repair?.filter { !$0.isWhitespace } == "108,00€")
    let report = try #require(closing.report)
    #expect(report.title == "Terminée le 24 décembre à 17:00")
    #expect(report.outcome == "Équipement non remis en service")
    #expect(report.parts.map(\.count) == ["× 1,5"])
    let review = try #require(closing.review)
    #expect(review.canReview)
    #expect(review.notice.hasPrefix("Vous pouvez noter jusqu'au 31 décembre 2026."))
    #expect(!closing.isUnavailable)
  }

  @Test("intervention en cours : ni prix final ni avis demandés à l'API")
  func inProgress() async throws {
    let closing = try closing(try await screen(status: "IN_PROGRESS"))
    #expect(closing.report != nil)
    #expect(closing.finalPrice == nil)
    #expect(await server.count("GET \(Self.request)/final-price") == 0)
    #expect(await server.count("GET \(Self.request)/review") == 0)
  }

  @Test("technicien attribué, rien de commencé : pas de fin d'intervention")
  func assigned() async throws {
    #expect(try tracking(try await screen(status: "ASSIGNED")).closing == nil)
    #expect(await server.count("GET \(Self.request)/intervention") == 0)
  }

  @Test("prix illisible : l'écran le dit et garde celui déjà lu ; accès refusé : partie absente")
  func partial() async throws {
    let screen = try await screen(
      price: [Sample.price, .refusal(500, "internal_error")],
      review: [.refusal(403, "forbidden")])
    #expect(try closing(screen).review == nil)
    #expect(try !closing(screen).isUnavailable)
    await screen.refresh()
    #expect(try closing(screen).isUnavailable)
    #expect(try closing(screen).finalPrice != nil)
  }

  @Test("avis : même clé après une coupure, commentaire sans espaces, puis affiché")
  func review() async throws {
    let screen = try await screen(review: [Sample.toReview, Sample.reviewed])
    let route = "POST \(Self.request)/review"
    await server.on(route, .init(status: 201, body: "{}"))
    var draft = ReviewDraft()
    draft.punctuality = 5
    #expect(!draft.isComplete)
    draft.competence = 4
    draft.comment = " Rapide. "
    #expect(draft.isComplete)

    await server.cutNetwork()
    #expect(await !screen.decide(.review(draft)))
    let key = try #require(try await last(route).value(forHTTPHeaderField: "Idempotency-Key"))
    await server.cutNetwork(false)
    #expect(await screen.decide(.review(draft)))
    let sent = try await last(route)
    #expect(sent.value(forHTTPHeaderField: "Idempotency-Key") == key)
    let body = try JSONSerialization.jsonObject(with: try #require(sent.httpBody)) as? NSDictionary
    #expect(
      body == ["punctuality_rating": 5, "competence_rating": 4, "comment": "Rapide."])

    let state = try #require(try closing(screen).review)
    #expect(!state.canReview)
    #expect(state.review?.signature == "Avis de Camille, le 25 décembre 2026")
    #expect(state.review?.comment == "Commentaire masqué par l'administration.")
  }

  @Test("commentaire coupé à 1 000 caractères")
  func longComment() {
    var draft = ReviewDraft()
    draft.comment = String(repeating: "é", count: 1200)
    #expect(draft.comment.count == 1000)
  }

  @Test("code bloqué : on peut en créer un autre ; un code qui marche se garde")
  func startCode() async throws {
    let locked = """
      {"code": "4821", "locked": true, "purpose": "ARRIVAL", "presence_minutes": 10,
       "allowed_actions": ["renew"]}
      """
    let screen = try await screen(status: "ASSIGNED", code: locked)
    #expect(try tracking(screen).startCode?.canRenew == true)
    await server.on("POST \(Self.request)/start-code/renew", .init(body: "{}"))
    await server.on("GET \(Self.request)/start-code", Sample.startCode)
    #expect(await screen.decide(.renewStartCode))
    #expect(try tracking(screen).startCode?.canRenew == false)
  }
}

extension Sample {
  static let price = FakeServer.Answer(
    body: """
      {"travel_fee_cents": 4200, "quote_total_cents": 10800, "quote_subtotal_cents": 9000,
       "quote_vat_cents": 1800, "total_cents": 15000, "currency": "EUR"}
      """)

  static let report = FakeServer.Answer(
    body: """
      {"id": "i1", "status": "COMPLETED", "started_at": "2026-12-24T15:00:00.000Z",
       "completed_at": "2026-12-24T16:00:00.000Z", "work_done": "Résistance remplacée.",
       "back_in_service": false, "remark": null,
       "replaced_parts": [{"label": "Résistance", "reference": null, "quantity": 1.5}],
       "photos": [{"id": "p1", "kind": "BEFORE", "mime_type": "image/jpeg", "expired": true},
        {"id": "p2", "kind": "AFTER", "mime_type": "image/jpeg", "expired": false}], "allowed_actions": []}
      """)

  static let toReview = FakeServer.Answer(
    body: """
      {"review": null, "deadline": "2026-12-31T16:00:00.000Z", "allowed_actions": ["review"]}
      """)

  static let reviewed = FakeServer.Answer(
    body: """
      {"review": {"id": "v1", "punctuality_rating": 5, "competence_rating": 4, "comment": null,
        "comment_hidden": true, "author_first_name": "Camille",
        "created_at": "2026-12-25T09:00:00.000Z"},
       "deadline": "2026-12-31T16:00:00.000Z", "allowed_actions": []}
      """)
}
