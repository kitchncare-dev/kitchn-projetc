import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Compétences, zone et équipe")
struct ProfileTests {
  private static let coverage = "GET v1/me/technician-profile/coverage"
  private static let saveSkills = "PUT v1/me/technician-profile/skills"
  private static let saveZone = "PUT v1/me/technician-profile/service-area"
  private static let team = "v1/organizations/o1/technicians"
  private let server = FakeServer()

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    return AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
  }

  private func body(_ route: String) async throws -> NSDictionary {
    let index = try #require(await server.calls.lastIndex(of: route))
    let data = try #require(await server.requests[index].httpBody)
    return try #require(try JSONSerialization.jsonObject(with: data) as? NSDictionary)
  }

  // MARK: Compétences

  @Test("une catégorie cochée couvre ses sous-catégories et leurs types, qui ne partent pas")
  func skills() async throws {
    await server.on(
      Self.coverage,
      .init(
        body: """
          {"skills": {"categories": [{"id": "cooking"},
            {"id": "old"}],
           "equipment_types": [{"id": "dishwasher"}]},
           "allowed_actions": ["update"]}
          """))
    await server.on(
      "GET v1/catalog/categories",
      .init(
        body: """
          [{"id": "hot", "name": "Chaud", "children": [
            {"id": "cooking", "name": "Cuisson", "children": []},
            {"id": "washing", "name": "Laverie", "children": []}]},
           {"id": "cold", "name": "Froid", "children": []}]
          """))
    let filler = (1...100).map { ("f\($0)", "Autre \($0)", "cold") }
    await server.on(
      "GET v1/catalog/equipment-types", Self.types(filler),
      Self.types([
        ("oven", "Four mixte", "cooking"), ("dishwasher", "Lave-vaisselle", "washing"),
        ("ice", "Machine à glaçons", "cold"),
      ]))
    let screen = SkillsScreen(session: try await session())
    await screen.refresh()
    #expect(screen.state == .loaded && screen.canEdit && !screen.hasChanges)
    #expect(screen.rows.map(\.depth) == [0, 1, 1, 0])
    #expect(screen.shownTypes.count == 102)
    screen.search = " GLACONS"
    #expect(screen.shownTypes.map(\.id) == ["ice"])

    let (hot, cooking) = (screen.rows[0].category, screen.rows[1].category)
    #expect(screen.isChosen(cooking) && !screen.isCovered(cooking))
    screen.set(hot, isChosen: true)
    #expect(screen.isCovered(cooking) && screen.hasChanges)
    await server.on(Self.saveSkills, .init(body: "{}"))
    await screen.save()
    #expect(
      try await body(Self.saveSkills)
        == ["category_ids": ["hot"], "equipment_type_ids": [String]()] as NSDictionary)
    #expect(screen.isSaved && !screen.hasChanges)
    // Décocher la famille rend le choix précédent
    screen.set(hot, isChosen: false)
    #expect(screen.isChosen(cooking) && screen.hasChanges)
  }

  private static func types(_ types: [(String, String, String)]) -> FakeServer.Answer {
    let items = types.map { #"{"id": "\#($0.0)", "name": "\#($0.1)", "category_id": "\#($0.2)"}"# }
    return .init(body: #"{"items": [\#(items.joined(separator: ","))], "total": 103}"#)
  }

  // MARK: Zone

  @Test("zone : saisie contrôlée, départements normalisés, adresse introuvable signalée")
  func zone() async throws {
    await server.on(
      Self.coverage, .init(body: #"{"service_area": null, "allowed_actions": ["update"]}"#))
    let form = ZoneForm(session: try await session())
    await form.refresh()
    #expect(form.canEdit && form.radius == 30 && form.errors.isEmpty)
    await form.save()
    #expect(Set(form.errors.keys) == [.street, .postalCode, .city])
    form.street = " 4 rue des Artisans "
    form.postalCode = "69007"
    form.city = "Lyon"
    form.departments = "69, 20"
    #expect(form.errors == [.departments: "« 20 » n'est pas un département de métropole."])
    form.departments = "69; 2a 1"
    await server.on(
      Self.saveZone, .refusal(422, "address_not_found", "Adresse introuvable"),
      .init(
        body: """
          {"service_area": {"address_line1": "4 rue des Artisans", "address_line2": null,
           "postal_code": "69007", "city": "Lyon", "radius_km": 30,
           "department_codes": ["01", "2A", "69"]}, "allowed_actions": ["update"]}
          """))
    await form.save()
    #expect(form.error == "Adresse introuvable" && form.hasChanges)
    await form.save()
    #expect(form.error == nil && form.isSaved && !form.hasChanges)
    #expect(form.departments == "01, 2A, 69")
    #expect(
      try await body(Self.saveZone)
        == [
          "address_line1": "4 rue des Artisans", "postal_code": "69007", "city": "Lyon",
          "radius_km": 30, "department_codes": ["01", "2A", "69"],
        ] as NSDictionary)
  }

  @Test("adresse : proposée pendant la saisie, puis choisie d'un appui")
  func suggestedAddress() async throws {
    await server.on(
      Self.coverage, .init(body: #"{"service_area": null, "allowed_actions": ["update"]}"#))
    let suggestions = "GET v1/addresses/suggestions"
    await server.on(
      suggestions,
      .init(
        body: """
          {"items": [{"label": "4 Rue des Artisans 69007 Lyon", "address_line1": "4 Rue des Artisans",
            "postal_code": "69007", "city": "Lyon", "country_code": "FR", "latitude": 45.7,
            "longitude": 4.8}]}
          """), .refusal(503, "geocoding_unavailable"))
    let form = ZoneForm(session: try await session())
    await form.refresh()
    form.street = "4 "
    await form.suggestAddresses()
    #expect(await server.count(suggestions) == 0)
    form.street = "4 rue des art"
    await form.suggestAddresses()
    let found = try #require(form.suggestions.first)
    form.choose(found)
    #expect(form.street == "4 Rue des Artisans" && form.postalCode == "69007")
    #expect(form.city == "Lyon" && form.suggestions.isEmpty)
    // Le choix change la rue : il ne relance pas la recherche
    await form.suggestAddresses()
    #expect(await server.count(suggestions) == 1)
    form.street = "12 rue"
    await form.suggestAddresses()
    #expect(form.suggestions.isEmpty && form.error == nil)
  }

  // MARK: Équipe

  @Test("équipe : compte créé avec ses identifiants, puis technicien retiré")
  func manageTeam() async throws {
    let list = "GET \(Self.team)"
    let member = Self.member()
    await server.on(
      list, .init(body: #"{"items": []}"#), .init(body: #"{"items": [\#(member)]}"#),
      .init(body: #"{"items": []}"#))
    let screen = TeamScreen(session: try await session(), organizationID: "o1")
    await screen.refresh()
    #expect(screen.state == .loaded([]))
    #expect(await !screen.add(firstName: "Karim", lastName: " ", email: "k@example.com", phone: ""))
    #expect(screen.error != nil)
    await server.on(
      "POST \(Self.team)", .refusal(409, "email_taken", "Adresse déjà utilisée"),
      .init(
        status: 201, body: #"{"technician": \#(member), "temporary_password": "abcd-1234"}"#))
    #expect(
      await !screen.add(firstName: "Karim", lastName: "Benali", email: "k@example.com", phone: ""))
    #expect(screen.error == "Adresse déjà utilisée" && screen.credentials == nil)
    #expect(
      await screen.add(firstName: "Karim", lastName: "Benali", email: "k@example.com", phone: ""))
    #expect(screen.credentials?.password == "abcd-1234")
    guard case .loaded(let members) = screen.state, let added = members.first else {
      Issue.record("équipe non relue")
      return
    }
    #expect(added.status == "Première connexion à faire" && added.canRemove)
    await server.on("POST \(Self.team)/p1/remove", .init(status: 204))
    await screen.remove(added)
    #expect(screen.state == .loaded([]) && screen.error == nil)
  }

  private static func member() -> String {
    """
    {"technician_profile_id": "p1", "first_name": "Karim", "last_name": "Benali",
     "email": "k@example.com", "role": "MEMBER", "verification_status": "ACCEPTED",
     "provisional_account": true, "online": false, "active_missions": 0,
     "allowed_actions": ["reset_password", "remove"]}
    """
  }
}
