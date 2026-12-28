import Foundation
import Testing

@testable import KitchnCore

@MainActor
@Suite("Demandes du restaurateur")
struct RequestTests {
  private static let list = "GET v1/organizations/o1/service-requests"
  private static let detail = "GET v1/service-requests/r1"

  private let server = FakeServer()
  private let store = MemoryTokenStore("refresh-1")

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    return AppSession(api: try makeAPI(server, store))
  }

  private func requestList() async throws -> RequestList {
    RequestList(session: try await session(), organizationID: "o1")
  }

  private func content(_ list: RequestList) throws -> RequestList.Content {
    guard case .loaded(let content) = list.state else {
      throw Unexpected(state: "\(list.state)")
    }
    return content
  }

  private func tracking(_ screen: RequestScreen) throws -> RequestTracking {
    guard case .loaded(let tracking, _) = screen.state else {
      throw Unexpected(state: "\(screen.state)")
    }
    return tracking
  }

  private struct Unexpected: Error { let state: String }

  private func query(_ index: Int) async throws -> String {
    let requests = await server.requests.filter {
      $0.url?.path.contains("service-requests") == true
    }
    return try #require(requests[index].url?.query)
  }

  // MARK: Liste

  @Test("chaque vue demande les bonnes demandes, et une vue déjà lue se réaffiche aussitôt")
  func views() async throws {
    let list = try await requestList()
    await server.on(Self.list, Sample.requests(["r1"]), Sample.requests([]), Sample.requests([]))
    #expect(list.state == .loading)
    await list.refresh()
    #expect(try content(list).requests.map(\.id) == ["r1"])
    list.view = .closed
    #expect(list.state == .loading)
    await list.refresh()
    #expect(try content(list).requests.isEmpty)
    list.view = .drafts
    await list.refresh()
    list.view = .active
    #expect(try content(list).requests.map(\.id) == ["r1"])

    #expect(try await query(0) == "phase=ACTIVE&limit=20&offset=0")
    #expect(try await query(1) == "phase=CLOSED&limit=20&offset=0")
    #expect(try await query(2) == "status=DRAFT&limit=20&offset=0")
  }

  @Test("la suite s'ajoute sans doublon, et une relecture garde ce qui est affiché")
  func loadMore() async throws {
    let list = try await requestList()
    let first = (1...20).map { "r\($0)" }
    await server.on(Self.list, Sample.requests(first), Sample.requests(["r20", "r21"]))
    await list.refresh()
    #expect(try content(list).hasMore)
    await list.loadMore()
    #expect(try content(list).requests.count == 21)
    #expect(try !content(list).hasMore)
    #expect(try await query(1) == "phase=ACTIVE&limit=20&offset=20")
    await list.loadMore()
    #expect(await server.count(Self.list) == 2)
    await list.refresh()
    #expect(try await query(2) == "phase=ACTIVE&limit=21&offset=0")
  }

  @Test("hors ligne : on peut réessayer, puis la liste déjà lue reste affichée")
  func offline() async throws {
    let list = try await requestList()
    await server.on(Self.list, Sample.requests(["r1"]))
    let message = "Vérifiez votre connexion, puis réessayez."
    await server.cutNetwork()
    await list.refresh()
    #expect(list.state == .failed(message: message))
    await server.cutNetwork(false)
    await list.refresh()
    #expect(try content(list).warning == nil)
    await server.cutNetwork()
    await list.refresh()
    #expect(try content(list).requests.count == 1)
    #expect(try content(list).warning == message)
  }

  @Test("écran quitté pendant la lecture : aucune erreur affichée")
  func cancelled() async throws {
    let list = try await requestList()
    await server.cutNetwork()
    let task = Task { await list.refresh() }
    task.cancel()
    await task.value
    #expect(list.state == .loading)
  }

  @Test("session révoquée : retour à la connexion")
  func revoked() async throws {
    let session = try await session()
    await server.on(Self.list, .refusal(401, "unauthorized"))
    let list = RequestList(session: session, organizationID: "o1")
    await list.refresh()
    #expect(session.state == .signedOut(notice: APIError.sessionEnded.message))
  }

  @Test("une recherche en cours est relue toute seule, jusqu'à ce qu'elle aboutisse")
  func followsSearch() async throws {
    let list = try await requestList()
    await server.on(
      Self.list, Sample.requests(["r1"], status: "SUBMITTED"),
      Sample.requests(["r1"], status: "SUBMITTED"), Sample.requests(["r1"], status: "ASSIGNED"))
    await list.follow(every: .milliseconds(1))
    #expect(await server.count(Self.list) == 3)
    #expect(try content(list).requests.first?.status == .assigned)
  }

  @Test("statut inconnu : la demande reste lisible")
  func unknownStatus() async throws {
    let list = try await requestList()
    await server.on(Self.list, Sample.requests(["r1"], status: "PAUSED"))
    await list.refresh()
    #expect(try content(list).requests.first?.status == .unknown)
  }

  @Test("dates à l'heure de Paris, urgence et décision attendue")
  func labels() async throws {
    let list = try await requestList()
    await server.on(
      Self.list,
      Sample.requests(["r1"], urgency: "SCHEDULED", actions: ["accept_price_increase"]))
    await list.refresh()
    let request = try #require(try content(list).requests.first)
    #expect(request.dateLabel == "Envoyée le 24 décembre 2026")
    #expect(request.urgencyLabel == "Planifiée le 2 janvier à 09:30")
    #expect(!request.isUrgent)
    #expect(request.pendingDecision == "Décision attendue : hausse des frais proposée")
  }

  // MARK: Suivi

  private func noQuote() async {
    await server.on("\(Self.detail)/messages/unread-count", Sample.unread(2))
    for document in ["diagnosis", "quote"] {
      await server.on("\(Self.detail)/\(document)", .refusal(404, "not_found"))
    }
  }

  @Test("technicien en route : nom abrégé, arrivée prévue, code et étapes dans l'ordre")
  func trackingOnTheWay() async throws {
    await server.on(Self.detail, Sample.request(assignment: Sample.assignment))
    await noQuote()
    await server.on("\(Self.detail)/status-history", Sample.history)
    await server.on("\(Self.detail)/start-code", Sample.startCode)
    let screen = RequestScreen(session: try await session(), requestID: "r1")
    await screen.refresh()
    let tracking = try tracking(screen)
    #expect(tracking.phase == "Technicien en route")
    #expect(tracking.arrival == "Arrivée prévue vers 15:40")
    #expect(tracking.details.technicianName == "Sacha M.")
    #expect(tracking.details.travelFee?.filter { !$0.isWhitespace } == "42,00€")
    #expect(tracking.startCode?.code == "4821")
    #expect(tracking.unreadMessages == 2)
    #expect(
      tracking.steps.map(\.title) == [
        "Demande envoyée", "Aucun technicien disponible", "Recherche relancée",
        "Technicien trouvé", "Technicien en route",
      ])
  }

  @Test("historique et code illisibles : la fiche s'affiche quand même, et le dit")
  func partialTracking() async throws {
    await server.on(Self.detail, Sample.request(assignment: Sample.assignment))
    await noQuote()
    await server.on("\(Self.detail)/status-history", .refusal(500, "internal_error"))
    await server.on("\(Self.detail)/start-code", .refusal(500, "internal_error"))
    let screen = RequestScreen(session: try await session(), requestID: "r1")
    await screen.refresh()
    let tracking = try tracking(screen)
    #expect(tracking.isStartCodeUnavailable)
    #expect(tracking.steps.count == 3)
  }

  @Test("sans technicien, le code n'est pas demandé")
  func noStartCode() async throws {
    await server.on(Self.detail, Sample.request(status: "NO_TECHNICIAN"))
    await server.on("\(Self.detail)/status-history", .init(body: "[]"))
    let screen = RequestScreen(session: try await session(), requestID: "r1")
    await screen.follow(every: .milliseconds(1))
    #expect(try !tracking(screen).isStartCodeUnavailable)
    #expect(await server.count(Self.detail) == 1)
  }

  @Test("demande introuvable : le message de l'API s'affiche")
  func missing() async throws {
    await server.on(Self.detail, .refusal(404, "not_found", "Demande introuvable."))
    await server.on("\(Self.detail)/status-history", .refusal(404, "not_found"))
    let screen = RequestScreen(session: try await session(), requestID: "r1")
    await screen.refresh()
    #expect(screen.state == .failed(message: "Demande introuvable."))
  }
}

extension Sample {
  static func requests(
    _ ids: [String], status: String = "NO_TECHNICIAN", urgency: String = "URGENT",
    actions: [String] = []
  ) -> FakeServer.Answer {
    let items = ids.map {
      "{\(summary($0, status: status, urgency: urgency, actions: actions))}"
    }
    return .init(body: #"{"items": [\#(items.joined(separator: ","))], "total": 99}"#)
  }

  static func request(
    status: String = "ASSIGNED", assignment: String = "null", urgency: String = "URGENT",
    actions: [String] = [], attachments: Int = 0
  ) -> FakeServer.Answer {
    .init(
      body: """
        {\(summary("r1", status: status, urgency: urgency, actions: actions)),
         "description": "Ne refroidit plus.",
         "attachments": [\((0..<attachments).map { #"{"id": "p\#($0)", "mime_type": "image/jpeg", "expired": false, "status": "READY"}"# }.joined(separator: ","))],
         "price_increase": {"status": "PROPOSED", "percent": 15, "new_travel_fee_cents": 4800},
         "created_by": {"id": "u1", "first_name": "Camille", "last_name": "Durand"},
         "travel_fee_cents": 4200, "currency": "EUR", "cancel_reason": null,
         "assignment": \(assignment)}
        """)
  }

  static let assignment = """
    {"id": "a1", "assigned_at": "2026-12-24T14:00:00.000Z",
     "technician": {"id": "t1", "first_name": "Sacha", "last_name": "Martin"},
     "travel_started_at": "2026-12-24T14:10:00.000Z", "arrived_at": null,
     "expected_arrival_at": "2026-12-24T14:40:00Z", "late_since": null}
    """

  static let history = FakeServer.Answer(
    body: """
      [{"id": "h1", "from_status": "DRAFT", "to_status": "SUBMITTED", "actor_user_id": "u1",
        "reason": null, "occurred_at": "2026-12-24T13:00:00.000Z"},
       {"id": "h2", "from_status": "SUBMITTED", "to_status": "NO_TECHNICIAN", "actor_user_id": null,
        "reason": null, "occurred_at": "2026-12-24T13:30:00.000Z"},
       {"id": "h3", "from_status": "NO_TECHNICIAN", "to_status": "SUBMITTED", "actor_user_id": "u1",
        "reason": null, "occurred_at": "2026-12-24T13:45:00.000Z"},
       {"id": "h4", "from_status": "SUBMITTED", "to_status": "ASSIGNED", "actor_user_id": "t1",
        "reason": null, "occurred_at": "2026-12-24T14:00:00.000Z"}]
      """)

  static let startCode = FakeServer.Answer(
    body: """
      {"start_code": {"code": "4821", "locked": false, "purpose": "ARRIVAL", "presence_minutes": 10,
       "allowed_actions": ["renew"]}}
      """)

  private static func summary(
    _ id: String, status: String, urgency: String, actions: [String]
  ) -> String {
    """
    "id": "\(id)", "organization_id": "o1", "establishment": {"id": "e1", "name": "Le Zinc"},
    "equipment": {"id": "q1", "display_name": "Armoire froide", "thermal_class": "COLD"},
    "urgency": "\(urgency)", "scheduled_for": "2027-01-02T08:30:00.000Z", "status": "\(status)",
    "submitted_at": "2026-12-24T13:00:00.000Z", "closed_at": null,
    "created_at": "2026-12-24T12:50:00.000Z",
    "allowed_actions": [\(actions.map { "\"\($0)\"" }.joined(separator: ","))]
    """
  }
}
