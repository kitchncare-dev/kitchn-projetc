import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Devis du technicien")
struct QuoteTests {
  private static let request = "v1/service-requests/r1"
  private static let quote = "v1/quotes/q1"

  private let server = FakeServer()

  /// Demande avec un technicien ; `quotes` sont les lectures successives du devis.
  private func screen(_ quotes: FakeServer.Answer...) async throws -> RequestScreen {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on("GET \(Self.request)", Sample.request(assignment: Sample.assignment))
    await server.on("GET \(Self.request)/status-history", .init(body: "[]"))
    await server.on("GET \(Self.request)/start-code", .init(body: #"{"start_code": null}"#))
    await server.on("GET \(Self.request)/diagnosis", Sample.diagnosis)
    await server.on("GET \(Self.request)/messages/unread-count", Sample.unread(0))
    await server.on("GET \(Self.request)/quote", answers: quotes)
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

  private func quote(_ screen: RequestScreen) throws -> Quote {
    try #require(try tracking(screen).quote)
  }

  private func last(_ route: String) async throws -> URLRequest {
    let index = try #require(await server.calls.lastIndex(of: route))
    return await server.requests[index]
  }

  private func body(_ route: String) async throws -> [String: String] {
    let data = try #require(try await last(route).httpBody)
    return try JSONDecoder().decode([String: String].self, from: data)
  }

  private func compact(_ text: String?) -> String? { text?.filter { !$0.isWhitespace } }

  // MARK: Lecture

  @Test("devis reçu : montants de l'API, délai à l'heure de Paris, étapes du suivi")
  func received() async throws {
    let screen = try await screen(Sample.quote("SUBMITTED", ["accept", "schedule", "refuse"]))
    let quote = try quote(screen)
    #expect(quote.awaitsDecision)
    #expect(quote.title == "Devis à décider")
    #expect(quote.explanation?.hasPrefix("Répondez avant 16:30.") == true)
    #expect(compact(quote.lines.first?.detail) == "Main-d'œuvre·1,5×60,00€HT")
    #expect(quote.totals.map { compact($0.price) } == ["90,00€", "18,00€", "108,00€", "42,00€"])
    #expect(compact(quote.immediateTotal) == "150,00€")
    #expect(quote.showsImmediateTotal)
    #expect(quote.slots.isEmpty, "choisir un créneau n'est pas encore permis")
    let tracking = try tracking(screen)
    #expect(tracking.diagnosis?.title == "Cause non identifiée")
    #expect(tracking.steps.suffix(2).map(\.title) == ["Diagnostic envoyé", "Devis reçu"])
  }

  @Test("pas encore de devis : rien à signaler")
  func none() async throws {
    let screen = try await screen(.refusal(404, "not_found"))
    #expect(try tracking(screen).quote == nil)
    #expect(try !tracking(screen).isQuoteUnavailable)
  }

  @Test("devis illisible : l'écran le dit, et garde celui déjà lu")
  func unavailable() async throws {
    let screen = try await screen(
      Sample.quote("SUBMITTED", ["accept"]), .refusal(500, "internal_error"))
    #expect(try !tracking(screen).isQuoteUnavailable)
    await screen.refresh()
    #expect(try tracking(screen).isQuoteUnavailable)
    #expect(try quote(screen).id == "q1")
  }

  @Test("à planifier : créneaux à choisir, sinon c'est au technicien de répondre")
  func toSchedule() async throws {
    let actions = ["choose_slot", "propose_slot", "refuse"]
    let slot = #"{"starts_at": "2027-01-05T08:00:00Z", "ends_at": "2027-01-05T10:00:00Z"}"#
    let screen = try await screen(
      Sample.quote("TO_SCHEDULE", actions),
      Sample.quote("TO_SCHEDULE", actions, customerSlot: slot),
      Sample.quote("SCHEDULED", ["renew_start_code"], chosenSlot: Sample.slot),
      Sample.quote("PAUSED", []))
    #expect(try quote(screen).awaitsDecision)
    #expect(try quote(screen).slots.map(\.label) == ["lun. 4 janvier à 09:00 – 11:00"])
    #expect(try quote(screen).explanation?.contains("avant le 26 décembre à 16:30") == true)
    #expect(try tracking(screen).phase == "Réparation à planifier")
    await screen.refresh()
    #expect(try !quote(screen).awaitsDecision)
    #expect(try quote(screen).title == "Créneau proposé au technicien")
    #expect(try quote(screen).slot == "mar. 5 janvier à 09:00 – 11:00")
    await screen.refresh()
    #expect(try tracking(screen).phase == "Réparation planifiée")
    #expect(try quote(screen).slot == "lun. 4 janvier à 09:00 – 11:00")
    await screen.refresh()
    #expect(try quote(screen).title == "Devis", "statut inconnu")
  }

  // MARK: Réponse

  @Test("réparer maintenant : même clé après une coupure, puis le devis est relu")
  func accept() async throws {
    let screen = try await screen(
      Sample.quote("SUBMITTED", ["accept"]), Sample.quote("ACCEPTED", []))
    let route = "POST \(Self.quote)/accept"
    await server.on(route, .init(body: "{}"))
    await server.cutNetwork()
    #expect(await !screen.decide(.quote(id: "q1", .accept)))
    #expect(screen.decisionError == APIError.unreachable.message)
    let key = try #require(try await last(route).value(forHTTPHeaderField: "Idempotency-Key"))
    await server.cutNetwork(false)
    #expect(await screen.decide(.quote(id: "q1", .accept)))
    #expect(try await last(route).value(forHTTPHeaderField: "Idempotency-Key") == key)
    #expect(screen.decisionError == nil)
    #expect(try !quote(screen).awaitsDecision)
  }

  @Test("planifier, choisir ou proposer un créneau, refuser : ce qui part à l'API")
  func otherAnswers() async throws {
    let screen = try await screen(Sample.quote("TO_SCHEDULE", ["choose_slot"]))
    for action in ["schedule", "choose-slot", "propose-slot", "refuse"] {
      await server.on("POST \(Self.quote)/\(action)", .init(body: "{}"))
    }
    #expect(await screen.decide(.quote(id: "q1", .schedule)))
    #expect(await screen.decide(.quote(id: "q1", .choose(slotID: "s1"))))
    #expect(try await body("POST \(Self.quote)/choose-slot") == ["slot_id": "s1"])
    #expect(await screen.decide(.quote(id: "q1", .refuse(reason: " Trop cher. "))))
    #expect(try await body("POST \(Self.quote)/refuse") == ["reason": "Trop cher."])

    let now = try Date("2026-12-24T14:00:00Z", strategy: .iso8601)
    let proposal = SlotProposal(now: now)
    #expect(proposal.label == "ven. 25 décembre à 09:00 – 11:00")
    #expect(proposal.range.contains(proposal.start))
    #expect(await screen.decide(.quote(id: "q1", .propose(proposal))))
    #expect(
      try await body("POST \(Self.quote)/propose-slot")
        == ["starts_at": "2026-12-25T08:00:00Z", "ends_at": "2026-12-25T10:00:00Z"])
  }

  @Test("délai écoulé entre-temps : message de l'API, et le devis est relu")
  func tooLate() async throws {
    let screen = try await screen(
      Sample.quote("SUBMITTED", ["accept"]), Sample.quote("TO_SCHEDULE", ["choose_slot"]))
    await server.on(
      "POST \(Self.quote)/accept", .refusal(409, "quote_not_acceptable", "Délai écoulé."))
    #expect(await !screen.decide(.quote(id: "q1", .accept)))
    #expect(screen.decisionError == "Délai écoulé.")
    #expect(try quote(screen).title == "Créneau à choisir")
    screen.clearError()
    #expect(screen.decisionError == nil)
  }
}

extension Sample {
  static let diagnosis = FakeServer.Answer(
    body: """
      {"id": "d1", "cause_identified": false, "findings": "Pièce à commander.",
       "created_at": "2026-12-24T15:00:00.000Z"}
      """)

  static let slot = """
    {"id": "s1", "starts_at": "2027-01-04T08:00:00.000Z", "ends_at": "2027-01-04T10:00:00.000Z"}
    """

  static func quote(
    _ status: String, _ actions: [String], customerSlot: String = "null",
    chosenSlot: String = "null"
  ) -> FakeServer.Answer {
    .init(
      body: """
        {"id": "q1", "service_request_id": "r1", "assignment_id": "a1", "status": "\(status)",
         "technician": {"id": "t1", "first_name": "Sacha", "last_name": "Martin"},
         "version": {"number": 1, "immediate_available": true, "note": null, "currency": "EUR",
          "lines": [{"position": 1, "kind": "LABOR", "label": "Réparation", "quantity": 1.5,
           "unit_price_cents": 6000, "vat_rate_bp": 2000, "total_cents": 9000}],
          "slots": [\(slot)], "subtotal_cents": 9000, "vat_cents": 1800, "total_cents": 10800,
          "travel_fee_cents": 4200, "total_with_travel_fee_cents": 15000,
          "created_at": "2026-12-24T15:15:00.000Z"},
         "start_code": null, "decision_deadline": "2026-12-24T15:30:00.000Z",
         "scheduling_deadline": "2026-12-26T15:30:00.000Z", "chosen_slot": \(chosenSlot),
         "customer_slot": \(customerSlot), "travel_fee_included": null, "decided_at": null,
         "history": [{"from_status": null, "to_status": "SUBMITTED", "actor_user_id": "t1",
          "reason": null, "occurred_at": "2026-12-24T15:15:00.000Z"}],
         "allowed_actions": [\(actions.map { "\"\($0)\"" }.joined(separator: ","))]}
        """)
  }
}
