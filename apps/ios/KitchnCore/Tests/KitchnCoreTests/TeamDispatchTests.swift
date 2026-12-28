import Foundation
import Testing

@testable import KitchnCore

@MainActor
@Suite("Répartition dans l'équipe")
struct TeamDispatchTests {
  private static let offers = "GET v1/organizations/o1/team-offers"
  private static let missions = "GET v1/organizations/o1/team-assignments"
  private static let none = FakeServer.Answer(body: #"{"items": []}"#)
  private let server = FakeServer()

  private func screen() async throws -> TeamDispatchScreen {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    return TeamDispatchScreen(
      session: AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1"))),
      organizationID: "o1")
  }

  private func content(_ screen: TeamDispatchScreen) throws -> TeamDispatchScreen.Content {
    guard case .loaded(let content) = screen.state else { throw APIError.unreadable }
    return content
  }

  private func key(_ route: String) async throws -> String? {
    let index = try #require(await server.calls.lastIndex(of: route))
    return await server.requests[index].value(forHTTPHeaderField: "Idempotency-Key")
  }

  @Test("demande : une ligne, ses techniciens, puis confiée avec la même clé après une coupure")
  func assign() async throws {
    let screen = try await screen()
    await server.on(Self.offers, Self.teamOffers, Self.none)
    await server.on(Self.missions, Self.none)
    await screen.refresh()
    let offer = try #require(try content(screen).offers.first)
    #expect(offer.id == "r1" && offer.offer.equipment.name == "Armoire froide")
    #expect(offer.recipients.map(\.isOnline) == [true, false])
    #expect(offer.recipients[0].detail == "4 km · \(money(3570, currency: "EUR"))")
    #expect(offer.recipients[1].detail == "Hors ligne")

    let accept = "POST v1/offers/p1/accept"
    await server.on(accept, .refusal(503, "unavailable"), Sample.offer(status: "ACCEPTED"))
    await screen.assign(offer, to: offer.recipients[0])
    #expect(screen.error != nil && screen.notice == nil)
    let first = try await key(accept)
    await screen.assign(offer, to: offer.recipients[0])
    #expect(try await key(accept) == first && first != nil)
    #expect(screen.notice == "Demande confiée à Karim" && screen.error == nil)
    #expect(try content(screen).offers.isEmpty)
  }

  @Test("demande prise entre-temps : c'est dit, et la liste est relue")
  func taken() async throws {
    let screen = try await screen()
    await server.on(Self.offers, Self.teamOffers, Self.none)
    await server.on(Self.missions, Self.none)
    await screen.refresh()
    let offer = try #require(try content(screen).offers.first)
    await server.on("POST v1/offers/p1/accept", .refusal(409, "offer_not_available"))
    await screen.assign(offer, to: offer.recipients[0])
    #expect(screen.error == "Trop tard : cette demande n'est plus disponible.")
    #expect(try content(screen).offers.isEmpty && screen.notice == nil)
  }

  @Test("mission : son avancement et les collègues possibles, puis confiée à l'un d'eux")
  func reassign() async throws {
    let screen = try await screen()
    await server.on(Self.offers, Self.none)
    await server.on(
      Self.missions, Self.teamMissions(Sample.mission(), candidates: Self.lea),
      Self.teamMissions(Sample.mission(travel: true), candidates: ""))
    await screen.refresh()
    let mission = try #require(try content(screen).missions.first)
    #expect(mission.progress == "Karim Benali · Pas encore parti")
    let lea = try #require(mission.candidates.first)

    let route = "POST v1/assignments/a1/reassign"
    await server.on(
      route, .refusal(409, "technician_offline", "Ce technicien est hors ligne."),
      Sample.mission())
    await screen.reassign(mission, to: lea)
    #expect(screen.error == "Ce technicien est hors ligne.")
    #expect(try content(screen).missions.first?.progress == "Karim Benali · En route")
    #expect(try content(screen).missions.first?.candidates.isEmpty == true)
    await screen.reassign(mission, to: lea)
    #expect(screen.notice == "Mission confiée à Léa")
    let index = try #require(await server.calls.lastIndex(of: route))
    let body = try #require(await server.requests[index].httpBody)
    #expect(String(decoding: body, as: UTF8.self) == #"{"technician_profile_id":"t2"}"#)
  }

  private static let lea = """
    {"technician_profile_id": "t2", "first_name": "Léa", "last_name": "Petit", "online": true}
    """

  private static let teamOffers = FakeServer.Answer(
    body: """
      {"items": [{"offer": \(Sample.offer().body), "recipients": [
        {"offer_id": "p1", "technician_profile_id": "t1", "first_name": "Karim",
         "last_name": "Benali", "online": true, "distance_km": 3.8, "technician_fee_cents": 3570},
        {"offer_id": "p2", "technician_profile_id": "t2", "first_name": "Léa",
         "last_name": "Petit", "online": false, "distance_km": null,
         "technician_fee_cents": 3570}]}]}
      """)

  private static func teamMissions(
    _ mission: FakeServer.Answer, candidates: String
  ) -> FakeServer.Answer {
    let own = mission.body.trimmingCharacters(in: .whitespacesAndNewlines).dropLast()
    return .init(
      body: """
        {"items": [\(own), "technician": {"technician_profile_id": "t1", "first_name": "Karim",
          "last_name": "Benali", "online": true}, "reassign_candidates": [\(candidates)]}]}
        """)
  }
}
