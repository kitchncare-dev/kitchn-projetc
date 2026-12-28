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
  private static let unread = "GET v1/assignments/a1/messages/unread-count"

  private let server = FakeServer()

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on(Self.unread, .init(body: #"{"unread_count": 2}"#))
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
    let screen = MissionScreen(session: try await session(), missionID: "a1")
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
    screen.code = "48210"
    await screen.perform(.confirmArrival)
    #expect(screen.error == "Code incorrect.")
    #expect(screen.code == "4821")
    await screen.perform(.confirmArrival)
    #expect(try loaded(screen).confirmedArrival?.contains("code du client") == true)
    #expect(screen.code.isEmpty)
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

extension Sample {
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

  fileprivate static func mission(
    scheduled: String? = nil, travel: Bool = false, arrival: String = "NOT_ON_SITE",
    isLate: Bool = false
  ) -> FakeServer.Answer {
    .init(
      body: """
        {"id": "a1", "status": "ACTIVE", "technician_user_id": "u1",
         "assigned_at": "2026-12-24T09:05:00.000Z",
         "travel_started_at": \(travel ? #""2026-12-24T09:35:00.000Z""# : "null"),
         "arrival": {"status": "\(arrival)", "radius_m": 150, "required_minutes": 10,
          "on_site_since": null, "confirms_at": null, "arrived_at": null, "confirmed_at": null,
          "method": \(arrival == "CONFIRMED" ? #""CODE""# : "null"), "last_distance_m": null},
         "lateness": {"expected_arrival_at": \(travel ? #""2026-12-24T10:05:00.000Z""# : "null"),
          "late_since": null, "reply_before": \(isLate ? #""2026-12-24T10:15:00.000Z""# : "null")},
         "scheduled_start": null,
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
         "allowed_actions": [\(isLate ? #""confirm_on_the_way""# : #""withdraw""#)]}
        """)
  }
}
