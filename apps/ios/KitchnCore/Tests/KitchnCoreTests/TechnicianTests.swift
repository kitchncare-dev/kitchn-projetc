import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Espace technicien")
struct TechnicianTests {
  private static let offer = "GET v1/offers/o1"
  private static let accept = "POST v1/offers/o1/accept"
  private static let presence = "POST v1/me/technician-profile/presence"
  private static let online = "PUT v1/me/technician-profile/online-status"
  private static let mission = "GET v1/assignments/a1"
  private static let positions = "POST v1/assignments/a1/positions"
  private static let diagnosis = "GET v1/assignments/a1/diagnosis"
  private static let quote = "GET v1/assignments/a1/quote"
  /// 24 décembre 2026, 10:30 à Paris
  private static let now = Date(timeIntervalSince1970: 1_798_104_600)
  private static let unread = "GET v1/assignments/a1/messages/unread-count"

  private let server = FakeServer()
  private let locator = FakeLocator()

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on(Self.unread, .init(body: #"{"unread_count": 2}"#))
    await server.on("\(Self.mission)/intervention", .refusal(404, "intervention_not_found"))
    return AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
  }

  /// Écran d'une proposition déjà lue, avec un technicien en ligne ou non.
  private func offerScreen(online: Bool) async throws -> OfferScreen {
    let session = try await session()
    let presence = Presence(session: session)
    await server.on(Self.online, Sample.online(online))
    await presence.set(online: online)
    await server.on(Self.offer, Sample.offer())
    let screen = OfferScreen(session: session, presence: presence, offerID: "o1")
    await screen.refresh()
    return screen
  }

  private func missionScreen(_ answers: FakeServer.Answer...) async throws -> MissionScreen {
    await server.on(Self.mission, answers: answers)
    let session = try await session()
    let screen = MissionScreen(
      session: session, tracker: TravelTracker(session: session, locator: locator),
      missionID: "a1")
    await screen.refresh()
    return screen
  }

  private func loaded(_ screen: MissionScreen) throws -> Mission {
    guard case .loaded(let mission, _) = screen.state else {
      throw Unexpected(state: "\(screen.state)")
    }
    return mission
  }

  private struct Unexpected: Error { let state: String }

  // MARK: Propositions

  @Test("avant l'acceptation : ville, distance et montant perçu, sans adresse")
  func pendingOffer() async throws {
    let screen = try await offerScreen(online: true)
    guard case .loaded(let offer, nil) = screen.state else {
      throw Unexpected(state: "\(screen.state)")
    }
    #expect(offer.equipment.name == "Armoire froide")
    #expect(offer.location == "Restaurant · Paris (75011) · à 4 km")
    #expect(offer.fee.hasPrefix("35,70"))
    #expect(offer.urgency.isUrgent)
    #expect(offer.canAccept && offer.canDecline)
    #expect(offer.place.directions == nil)
    #expect(offer.place.call == nil)
    #expect(
      offer.equipment.facts.map(\.label) == [
        "Famille", "Marque", "Puissance", "Fréquence de la panne",
      ])
    #expect(offer.equipment.facts.map(\.value) == ["Froid", "Liebherr", "1,5 kW", "Souvent"])
  }

  @Test("acceptation : la mission créée est connue ; un nouvel essai garde la même clé")
  func acceptOffer() async throws {
    let screen = try await offerScreen(online: true)
    await server.on(
      Self.accept, .init(status: 503),
      Sample.offer(status: "ACCEPTED", assignment: "a1", actions: ""))
    await screen.accept()
    #expect(screen.outcome == nil)
    #expect(screen.error != nil)
    await screen.accept()
    #expect(screen.outcome == .accepted(missionID: "a1"))
    #expect(screen.error == nil)
    let keys = await server.requests.filter { $0.url?.path.hasSuffix("accept") == true }
      .map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
    #expect(keys.count == 2)
    #expect(keys[0] != nil && keys[0] == keys[1])
  }

  @Test("hors ligne : passe en ligne avant d'accepter, et n'accepte pas si ce passage échoue")
  func goOnlineThenAccept() async throws {
    let screen = try await offerScreen(online: false)
    await server.on(Self.online, .refusal(422, "x", "Profil incomplet."), Sample.online(true))
    await server.on(Self.accept, Sample.offer(status: "ACCEPTED", assignment: "a1", actions: ""))
    await screen.accept()
    #expect(screen.error == "Profil incomplet.")
    #expect(await server.count(Self.accept) == 0)
    await screen.accept()
    #expect(screen.outcome == .accepted(missionID: "a1"))
    #expect(await server.calls.suffix(2) == [Self.online, Self.accept])
  }

  @Test("prise par un autre : c'est dit, et la proposition est relue")
  func takenOffer() async throws {
    let screen = try await offerScreen(online: true)
    await server.on(Self.accept, .refusal(409, "offer_not_available"))
    await server.on(Self.offer, Sample.offer(status: "TAKEN", actions: ""))
    await screen.accept()
    #expect(screen.error == "Trop tard : cette demande n'est plus disponible.")
    guard case .loaded(let offer, _) = screen.state else {
      throw Unexpected(state: "\(screen.state)")
    }
    #expect(offer.status == .taken)
    #expect(!offer.canAccept)
  }

  @Test("liste : un statut par vue, et la panne de réseau garde ce qui est affiché")
  func offerList() async throws {
    let list = OfferList(session: try await session())
    await server.on("GET v1/me/offers", Sample.offers([Sample.offer()]), Sample.offers([]))
    await list.refresh()
    list.view = .declined
    #expect(list.state == .loading)
    await list.refresh()
    let queries = await server.requests.compactMap { $0.url?.query }
    #expect(queries == ["status=PENDING&limit=20&offset=0", "status=DECLINED&limit=20&offset=0"])
    list.view = .pending
    await server.cutNetwork()
    await list.refresh()
    guard case .loaded(let content) = list.state else {
      throw Unexpected(state: "\(list.state)")
    }
    #expect(content.offers.count == 1)
    #expect(content.warning != nil)
  }

  // MARK: Présence

  @Test("présence : un refus garde l'état enregistré par l'API")
  func presenceRefused() async throws {
    let presence = Presence(session: try await session())
    await server.on(Self.online, Sample.online(true), .refusal(422, "x", "Impossible."))
    #expect(await presence.set(online: true))
    #expect(presence.status?.detail == "Vous pouvez accepter les demandes, jusqu'à 18:00.")
    #expect(await !presence.set(online: false))
    #expect(presence.status?.isOnline == true)
    #expect(presence.error == "Impossible.")
  }

  @Test("présence : relue dès la fin prévue de l'état, sans attendre cinq minutes")
  func presenceExpires() async throws {
    let presence = Presence(session: try await session())
    await server.on(Self.presence, Sample.online(true), Sample.online(false))
    let end = try Date("2026-12-24T17:00:00Z", strategy: .iso8601)
    let following = Task { await presence.follow(now: { end.addingTimeInterval(0.95) }) }
    while presence.status?.isOnline != false { try await Task.sleep(for: .milliseconds(10)) }
    following.cancel()
    #expect(await server.count(Self.presence) >= 2)
  }

  // MARK: Missions

  @Test("étapes : comme sur le site")
  func steps() async throws {
    let now = try Date("2026-12-24T09:30:00Z", strategy: .iso8601)
    func step(_ answer: FakeServer.Answer) throws -> Mission.Step {
      try Reply(body: Data(answer.body.utf8)).decoded(as: Mission.self).step(now: now)
    }
    #expect(try step(Sample.mission()) == .toStart)
    #expect(try step(Sample.mission(scheduled: "2026-12-28T08:00:00.000Z")) == .upcoming)
    #expect(try step(Sample.mission(scheduled: "2026-12-24T15:00:00.000Z")) == .toStart)
    #expect(try step(Sample.mission(travel: true)) == .onTheWay)
    #expect(try step(Sample.mission(travel: true, arrival: "CHECKING")) == .checkingArrival)
    #expect(try step(Sample.mission(travel: true, arrival: "CONFIRMED")) == .onSite)
  }

  @Test("fiche : adresse, itinéraire, appel, photo d'accès et messages non lus")
  func missionSheet() async throws {
    let screen = try await missionScreen(Sample.mission())
    let mission = try loaded(screen)
    #expect(screen.unreadMessages == 2)
    #expect(mission.place.address == "12 rue des Lilas\n75011 Paris")
    #expect(mission.place.call?.absoluteString == "tel:+33612345678")
    #expect(mission.place.directions?.query?.contains("dirflg=d") == true)
    #expect(mission.accessPhoto?.path == "v1/assignments/a1/access-photo")
    #expect(mission.attachments.map(\.path) == ["v1/assignments/a1/attachments/f1/download"])
  }

  @Test("départ : l'écran montre la réponse de l'API sans relire la mission")
  func startTravel() async throws {
    let screen = try await missionScreen(Sample.mission())
    await server.on("POST v1/assignments/a1/start-travel", Sample.mission(travel: true))
    await screen.perform(.startTravel)
    let mission = try loaded(screen)
    #expect(mission.travel == "En route depuis 10:35")
    #expect(mission.expectedArrival == "Arrivée prévue vers 11:05")
    #expect(mission.lateQuestion == nil)
    #expect(await server.count(Self.mission) == 1)
  }

  @Test("retard : la question de l'API s'affiche, puis disparaît une fois confirmée")
  func late() async throws {
    let screen = try await missionScreen(Sample.mission(travel: true, isLate: true))
    #expect(try loaded(screen).lateQuestion?.contains("avant 11:15") == true)
    await server.on("POST v1/assignments/a1/confirm-on-the-way", Sample.mission(travel: true))
    await screen.perform(.confirmOnTheWay)
    #expect(try loaded(screen).lateQuestion == nil)
  }

  @Test("code du client : quatre chiffres seulement ; une erreur le laisse à corriger")
  func arrivalCode() async throws {
    let route = "POST v1/assignments/a1/arrival-code"
    let screen = try await missionScreen(Sample.mission(travel: true))
    screen.code = "4 8a2"
    #expect(screen.code == "482")
    await screen.perform(.confirmArrival)
    #expect(screen.error == "Le code du client a quatre chiffres.")
    #expect(await server.count(route) == 0)

    await server.on(
      route, .refusal(422, "start_code_invalid", "Code incorrect."),
      Sample.mission(travel: true, arrival: "CONFIRMED"))
    await server.on(Self.diagnosis, .refusal(404, "diagnosis_not_found"))
    await server.on(Self.quote, .refusal(404, "quote_not_found"))
    screen.code = "48210"
    await screen.perform(.confirmArrival)
    #expect(screen.error == "Code incorrect.")
    #expect(screen.code == "4821")
    await screen.perform(.confirmArrival)
    #expect(try loaded(screen).confirmedArrival?.contains("code du client") == true)
    #expect(screen.code.isEmpty)
    #expect(screen.work == .init(diagnosis: nil, quote: nil))
  }

  @Test("désistement, et mission retirée entre-temps")
  func withdrawal() async throws {
    let screen = try await missionScreen(Sample.mission(), .refusal(404, "not_found"))
    await server.on(
      "POST v1/assignments/a1/withdraw", .refusal(409, "x", "Déjà sur place."), .init(status: 204))
    await screen.perform(.withdraw)
    #expect(!screen.isWithdrawn)
    #expect(screen.state == .ended)
    await screen.perform(.withdraw)
    #expect(screen.isWithdrawn)
  }

  // MARK: Position

  @Test("trajet : la première position part aussitôt, puis la dernière à intervalle régulier")
  func tracking() async throws {
    let session = try await session()
    let tracker = TravelTracker(session: session, locator: locator, every: .milliseconds(20))
    await server.on("GET v1/me/assignments", Sample.missions([Sample.mission(isTracked: true)]))
    await server.on(
      Self.positions, Sample.mission(isTracked: true),
      Sample.mission(arrival: "CHECKING", isTracked: true),
      Sample.mission(travel: true, arrival: "CONFIRMED"))
    await tracker.resume()
    #expect(tracker.missionID == "a1")
    locator.send(.position(Position(latitude: 48.85, longitude: 2.37, accuracy: 12.4)))
    while tracker.missionID != nil { try await Task.sleep(for: .milliseconds(5)) }
    // Immobile, le téléphone n'a donné qu'une position : l'arrivée s'est quand même confirmée
    #expect(await server.count(Self.positions) == 3)
    #expect(tracker.mission?.confirmedArrival != nil)
    let body = try #require(await server.requests.last { $0.httpMethod == "POST" }?.httpBody)
    let sent = try #require(try JSONSerialization.jsonObject(with: body) as? [String: Double])
    #expect(sent == ["latitude": 48.85, "longitude": 2.37, "accuracy_m": 12])
    try await Task.sleep(for: .milliseconds(60))
    #expect(await server.count(Self.positions) == 3)
    #expect(locator.isStopped)
  }

  @Test("trajet : une adresse non localisée renvoie au code, sans insister")
  func refusedPosition() async throws {
    let session = try await session()
    let tracker = TravelTracker(session: session, locator: locator)
    let travelling = try Sample.decoded(Sample.mission(isTracked: true))
    await server.on(
      Self.positions, .refusal(409, "establishment_not_located", "Saisissez le code."))
    tracker.update(travelling)
    locator.send(.position(Position(latitude: 48.85, longitude: 2.37, accuracy: -1)))
    while tracker.problem == nil { try await Task.sleep(for: .milliseconds(5)) }
    #expect(tracker.problem == "Saisissez le code.")
    tracker.update(travelling)
    #expect(tracker.missionID == nil)
  }

  @Test("trajet : sans autorisation, l'écran le dit et le départ se fait sans position")
  func deniedPosition() async throws {
    let session = try await session()
    let tracker = TravelTracker(session: session, locator: locator)
    await server.on(Self.mission, Sample.mission())
    await server.on("POST v1/assignments/a1/start-travel", Sample.mission(isTracked: true))
    let screen = MissionScreen(session: session, tracker: tracker, missionID: "a1")
    await screen.refresh()
    await screen.perform(.startTravel)
    let body = try #require(await server.requests.last?.httpBody)
    #expect(String(decoding: body, as: UTF8.self) == "{}")
    locator.send(.denied)
    while tracker.problem == nil { try await Task.sleep(for: .milliseconds(5)) }
    #expect(tracker.problem?.contains("code du client") == true)
    tracker.stop()
  }

  // MARK: Rapport et devis

  @Test("rapport : contrôlé, gardé jusqu'à l'envoi, puis oublié")
  func report() async throws {
    let session = try await session()
    let form = ReportForm(session: session, missionID: "a1")
    await form.send()
    #expect(form.error == "Indiquez si la cause est trouvée.")
    form.isCauseIdentified = true
    await form.send()
    #expect(form.error == "Décrivez ce que vous avez constaté.")
    form.findings = "Compresseur bloqué."

    let again = ReportForm(session: session, missionID: "a1")
    #expect(again.findings == "Compresseur bloqué.")
    #expect(again.isCauseIdentified == true)
    await server.on("POST v1/assignments/a1/diagnosis", .init(status: 503), .init(status: 201))
    await again.send()
    #expect(!again.isSent && again.error != nil)
    await again.send()
    #expect(again.isSent)
    #expect(ReportForm(session: session, missionID: "a1").findings.isEmpty)
  }

  @Test(
    "montants saisis à la française",
    arguments: [
      ("45,50", 4550), ("1 045,5", 104_550), ("12", 1200), ("0.07", 7), ("30 €", 3000),
      ("", nil), ("4,505", nil), ("abc", nil), ("-3", nil), ("1,2,3", nil), (",5", nil),
      ("9999999999999999999", nil),
    ] as [(String, Int?)])
  func amounts(text: String, expected: Int?) {
    #expect(QuoteForm.hundredths(text) == expected)
  }

  @Test("devis : champs signalés après un essai, puis corps exact et brouillon effacé")
  func firstQuote() async throws {
    let session = try await session()
    let form = QuoteForm(session: session, missionID: "a1", now: Self.now)
    #expect(form.errors.isEmpty)
    await form.send()
    let line = form.lines[0]
    #expect(form.errors == [.price(line.id): "Prix en euros, par exemple 45,50."])
    form.lines[0].price = "60"
    form.lines[0].quantity = "1,5"
    #expect(form.errors.isEmpty)
    form.addLine(.part)
    form.lines[1].label = " Joint de porte "
    form.lines[1].price = "125,50"
    form.lines[1].vat = 1000
    form.note = " Garantie deux ans. "

    // L'écran rouvert retrouve la saisie
    let again = QuoteForm(session: session, missionID: "a1", now: Self.now)
    #expect(again.lines == form.lines)
    await server.on("POST v1/assignments/a1/quote", .init(status: 201))
    await again.send()
    #expect(again.isSent)
    let body = try #require(await server.requests.last?.httpBody)
    let sent = try #require(try JSONSerialization.jsonObject(with: body) as? NSDictionary)
    #expect(
      sent
        == [
          "immediate_available": true, "slots": [Any](), "note": "Garantie deux ans.",
          "lines": [
            [
              "kind": "LABOR", "label": "Main-d'œuvre", "quantity": 1.5, "unit_price_cents": 6000,
              "vat_rate_bp": 2000,
            ],
            [
              "kind": "PART", "label": "Joint de porte", "quantity": 1, "unit_price_cents": 12550,
              "vat_rate_bp": 1000,
            ],
          ],
        ] as NSDictionary)
    #expect(QuoteForm(session: session, missionID: "a1", now: Self.now).lines.count == 1)
  }

  @Test("devis rouvert : mêmes lignes, créneaux obligatoires, envoyé comme nouvelle version")
  func revisedQuote() async throws {
    let session = try await session()
    let quote = try Sample.decoded(Sample.quote(status: "REOPENED", actions: "revise"), Quote.self)
    #expect(quote.needsTechnician)
    let form = QuoteForm(session: session, missionID: "a1", quote: quote, now: Self.now)
    #expect(form.mode == .revision)
    #expect(form.lines.map(\.price) == ["1255,00"])
    #expect(form.lines.map(\.vat) == [1000])
    form.slots = []
    await form.send()
    #expect(form.errors == [.slots: "Proposez au moins un créneau."])
    form.addSlot()
    form.addSlot()
    await server.on("POST v1/assignments/a1/quote/revise", .init(body: "{}"))
    await form.send()
    #expect(form.isSent)
    let body = try #require(await server.requests.last?.httpBody)
    let text = String(decoding: body, as: UTF8.self)
    #expect(text.contains("2026-12-25T08:00:00Z") && text.contains("2026-12-26T12:00:00Z"))
  }

  @Test("créneau du client : accepté tel quel, ou remplacé par ceux du technicien")
  func customerSlot() async throws {
    let slot = #"{"starts_at": "2026-12-28T08:00:00.000Z", "ends_at": "2026-12-28T10:00:00.000Z"}"#
    await server.on(Self.diagnosis, .refusal(404, "diagnosis_not_found"))
    await server.on(
      Self.quote,
      Sample.quote(status: "TO_SCHEDULE", actions: "propose_slots\", \"accept_slot", slot: slot),
      Sample.quote(status: "SCHEDULED", actions: "x"))
    let screen = try await missionScreen(Sample.mission(travel: true, arrival: "CONFIRMED"))
    let quote = try #require(screen.work?.quote)
    #expect(quote.technicianTitle == "Le client propose un créneau")
    #expect(quote.needsTechnician)
    let form = QuoteForm(
      session: try await session(), missionID: "a1", quote: quote, now: Self.now)
    #expect(form.mode == .slots && form.showsSlots)

    let route = "POST v1/assignments/a1/quote/accept-slot"
    await server.on(route, .init(body: "{}"))
    await screen.perform(.acceptSlot)
    let index = try #require(await server.calls.lastIndex(of: route))
    let body = try #require(await server.requests[index].httpBody)
    #expect(String(decoding: body, as: UTF8.self).contains("2026-12-28T08:00:00Z"))
    #expect(screen.work?.quote?.technicianTitle == "Planifié")
  }

  @Test("saisies : à la même personne seulement, et sept jours au plus")
  func draftStore() throws {
    let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    func open(_ user: String, now: Date = .now) -> DraftStore {
      let store = DraftStore(root: root)
      store.open(userID: user, now: now)
      return store
    }
    open("u1").write("texte", "report-a1")
    #expect(open("u1").read("report-a1") == "texte")
    let late: String? = open("u1", now: .now.addingTimeInterval(8 * 24 * 3600)).read("report-a1")
    #expect(late == nil)
    open("u1").write("texte", "report-a1")
    let other: String? = open("u2").read("report-a1")
    let back: String? = open("u1").read("report-a1")
    #expect(other == nil && back == nil)
  }

  // MARK: Messagerie

  @Test("messagerie du technicien : sa route, son côté et ses propres brouillons")
  func conversation() async throws {
    let session = try await session()
    await server.on(
      "GET v1/assignments/a1/messages",
      Sample.conversation([
        Sample.message("m1", at: "14:00", side: "CUSTOMER"),
        Sample.message("m2", at: "14:01", side: "TECHNICIAN", mine: true),
      ]))
    await server.on("POST v1/assignments/a1/messages/read", .init(status: 204))
    await server.on("GET v1/me/media-capabilities", Sample.capabilities)
    let screen = ConversationScreen(session: session, conversation: .assignment("a1"))
    await screen.refresh()
    #expect(screen.rows.map(\.isOurs) == [false, true])
    screen.draft.text = "J'arrive"
    #expect(session.outbox.notice(for: .assignment("a1")) == "Brouillon")
    #expect(session.outbox.notice(for: .request("a1")) == nil)
  }
}

/// GPS simulé.
@MainActor
final class FakeLocator: Locator {
  private var continuation: AsyncStream<LocatorUpdate>.Continuation?
  private let stream: AsyncStream<LocatorUpdate>
  private let stopped = Flag()

  var isStopped: Bool { stopped.isSet }

  init() {
    (stream, continuation) = AsyncStream.makeStream()
    continuation?.onTermination = { [stopped] _ in stopped.set() }
  }

  func current() async -> Position? { nil }
  func updates() -> AsyncStream<LocatorUpdate> { stream }
  func send(_ update: LocatorUpdate) { continuation?.yield(update) }

  private final class Flag: @unchecked Sendable {
    private let lock = NSLock()
    private var value = false
    var isSet: Bool { lock.withLock { value } }
    func set() { lock.withLock { value = true } }
  }
}

extension Sample {
  static func decoded<Value: Decodable>(
    _ answer: FakeServer.Answer, _ type: Value.Type = Mission.self
  ) throws -> Value {
    try Reply(body: Data(answer.body.utf8)).decoded()
  }

  fileprivate static func missions(_ missions: [FakeServer.Answer]) -> FakeServer.Answer {
    .init(body: #"{"items": [\#(missions.map(\.body).joined(separator: ","))], "total": 1}"#)
  }

  static func quote(
    status: String, actions: String, slot: String = "null"
  ) -> FakeServer.Answer {
    .init(
      body: """
        {"id": "q1", "status": "\(status)",
         "version": {"note": null, "currency": "EUR",
          "lines": [{"position": 1, "kind": "PART", "label": "Compresseur", "quantity": 1,
           "unit_price_cents": 125500, "vat_rate_bp": 1000, "total_cents": 125500}],
          "slots": [], "subtotal_cents": 125500, "vat_cents": 12550, "total_cents": 138050,
          "travel_fee_cents": 4200, "total_with_travel_fee_cents": 142250},
         "decision_deadline": "2026-12-24T09:45:00.000Z",
         "scheduling_deadline": "2026-12-26T09:20:00.000Z", "chosen_slot": null,
         "customer_slot": \(slot), "history": [], "allowed_actions": ["\(actions)"]}
        """)
  }

  fileprivate static func online(_ online: Bool) -> FakeServer.Answer {
    .init(
      body: """
        {"online": \(online), "source": "HOURS",
         "until": \(online ? #""2026-12-24T17:00:00.000Z""# : "null"),
         "paused_until": null, "changed_at": null}
        """)
  }

  fileprivate static func offers(_ offers: [FakeServer.Answer]) -> FakeServer.Answer {
    .init(body: #"{"items": [\#(offers.map(\.body).joined(separator: ","))], "total": 1}"#)
  }

  fileprivate static func offer(
    status: String = "PENDING", assignment: String? = nil,
    actions: String = #""accept", "decline""#
  ) -> FakeServer.Answer {
    .init(
      body: """
        {"id": "o1", "status": "\(status)", "service_request_id": "r1", "urgency": "URGENT",
         "scheduled_for": null, "description": "Ne refroidit plus.",
         "equipment": {"display_name": "Armoire froide", "thermal_class": "COLD",
          "equipment_type": {"name": "Armoire froide"}, "custom_type_name": null,
          "brand": {"name": "Liebherr"}, "custom_brand_name": null, "model": "", "power_kw": 1.5,
          "known_issues": null, "issue_frequency": "FREQUENT"},
         "place": {"city": "Paris", "postal_code": "75011", "kind": "RESTAURANT", "name": null,
          "address_line1": null, "address_line2": null, "contact_name": null,
          "contact_phone": null, "access_instructions": null},
         "distance_km": 3.8, "travel_fee_cents": 4200, "technician_fee_cents": 3570,
         "currency": "EUR", "zone": "A", "price_increased": false,
         "offered_at": "2026-12-24T09:00:00.000Z", "responded_at": null,
         "assignment_id": \(assignment.map { "\"\($0)\"" } ?? "null"), "allowed_actions": [\(actions)]}
        """)
  }

  static func mission(
    scheduled: String? = nil, travel: Bool = false, arrival: String = "NOT_ON_SITE",
    isLate: Bool = false, isTracked: Bool = false, presence: String? = nil
  ) -> FakeServer.Answer {
    let travel = travel || isTracked
    let actions =
      isTracked || presence != nil
      ? #""send_position", "withdraw""#
      : isLate ? #""confirm_on_the_way""# : #""withdraw""#
    return .init(
      body: """
        {"id": "a1", "status": "ACTIVE", "technician_user_id": "u1",
         "assigned_at": "2026-12-24T09:05:00.000Z",
         "travel_started_at": \(travel ? #""2026-12-24T09:35:00.000Z""# : "null"),
         "arrival": {"status": "\(arrival)", "radius_m": 150, "required_minutes": 10,
          "on_site_since": null, "confirms_at": null, "arrived_at": null, "confirmed_at": null,
          "method": \(arrival == "CONFIRMED" ? #""CODE""# : "null"), "last_distance_m": null},
         "lateness": {"expected_arrival_at": \(travel ? #""2026-12-24T10:05:00.000Z""# : "null"),
          "late_since": null, "reply_before": \(isLate ? #""2026-12-24T10:15:00.000Z""# : "null")},
         "scheduled_start": \(presence.map { #"{"status": "\#($0)", "confirms_at": null}"# } ?? "null"),
         "service_request": {"id": "r1", "status": "ASSIGNED",
          "urgency": "\(scheduled == nil ? "URGENT" : "SCHEDULED")",
          "scheduled_for": \(scheduled.map { "\"\($0)\"" } ?? "null"),
          "description": "Ne refroidit plus.", "equipment": {"display_name": "Armoire froide"},
          "place": {"city": "Paris", "postal_code": "75011", "kind": "RESTAURANT",
           "name": "Le Zinc", "address_line1": "12 rue des Lilas", "address_line2": null,
           "contact_name": "Camille Durand", "contact_phone": "+33 6 12 34 56 78",
           "access_instructions": "Entrée côté cour", "has_access_photo": true},
          "travel_fee_cents": 4200, "technician_fee_cents": 3570, "currency": "EUR",
          "attachments": [{"id": "f1", "mime_type": "image/jpeg", "expired": false,
           "status": "READY"}]},
         "allowed_actions": [\(actions)]}
        """)
  }
}
