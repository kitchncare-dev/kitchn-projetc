import Foundation
import Testing

@testable import KitchnCore

@MainActor
@Suite("Finances")
struct FinanceTests {
  private static let summary = "GET v1/me/finances"
  private static let operations = "GET v1/me/finances/operations"
  private let server = FakeServer()

  private func screen(_ side: FinanceSide = .technician) async throws -> FinanceScreen {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    // 31 décembre à 23:30 UTC : déjà janvier à Paris
    let now = try Date("2026-12-31T23:30:00Z", strategy: .iso8601)
    let session = AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
    return FinanceScreen(session: session, side: side, now: now)
  }

  @Test("mois à l'heure de Paris, sans dépasser le mois en cours ; un mois lu reste affiché")
  func months() async throws {
    let screen = try await screen()
    #expect(screen.month.label == "Janvier 2027" && screen.month.key == "2027-01")
    screen.showNext()
    #expect(screen.month.key == "2027-01")
    await server.on(Self.summary, Self.answer(), .init(status: 503))
    await server.on(Self.operations, Self.page(["1"]))
    await screen.refresh()
    #expect(await server.requests.last?.url?.query()?.contains("month=2027-01") == true)
    screen.showPrevious()
    #expect(screen.month.key == "2026-12" && screen.content == nil && screen.canShowNext)
    await screen.refresh()
    #expect(screen.content == nil && screen.error != nil)
    screen.showNext()
    #expect(screen.content?.operations.count == 1 && screen.error == nil)
  }

  @Test("perçu ou payé par le client : total, évolution et répartition")
  func amounts() async throws {
    let screen = try await screen()
    await server.on(Self.summary, Self.answer())
    await server.on(Self.operations, Self.page(["1"]))
    await screen.refresh()
    let content = try #require(screen.content)
    #expect(content.summary.total(net: true) == money(29_430, currency: nil))
    #expect(content.summary.total(net: false) == money(30_060, currency: nil))
    #expect(content.summary.comparison(net: true).hasPrefix("+47 %"))
    #expect(content.summary.comparison(net: false).hasSuffix("le mois précédent"))
    #expect(
      content.summary.natures(net: true).map(\.label) == ["Déplacements", "Main-d'œuvre", "Pièces"])
    #expect(content.summary.natures(net: true).first?.amount == money(3570, currency: nil))
    #expect(content.operations[0].amount(net: true) == money(3570, currency: nil))
    #expect(content.operations[0].summary == "24 déc. · Déplacement · Le Zinc")
  }

  @Test("restaurateur : dépenses de son organisation, opérations par pages")
  func customer() async throws {
    let screen = try await screen(.customer(organizationID: "o1"))
    let first = (1...20).map(String.init)
    await server.on("GET v1/organizations/o1/finances", Self.answer(isCustomer: true))
    await server.on(
      "GET v1/organizations/o1/finances/operations", Self.page(first), .init(status: 503),
      Self.page(["20", "21"]))
    await screen.refresh()
    #expect(screen.content?.summary.total(net: false) == money(30_060, currency: nil))
    #expect(screen.content?.summary.establishments?.items.first?.summary == "2 opérations")
    #expect(screen.content?.summary.establishments?.remainder?.label == "Autres (3)")
    await screen.loadMore()
    #expect(screen.content?.operations.count == 20 && screen.error != nil)
    await screen.loadMore()
    #expect(screen.content?.operations.count == 21 && screen.content?.hasMore == false)
  }

  @Test("export : le fichier du mois affiché ; un échec le dit")
  func export() async throws {
    let screen = try await screen()
    let route = "GET v1/me/finances/export"
    await server.on(route, .init(status: 503), .init(body: "date;montant"))
    screen.showPrevious()
    #expect(await screen.export() == nil && screen.error != nil)
    #expect(
      await screen.export() == .init(name: "recettes-2026-12.csv", data: Data("date;montant".utf8)))
    #expect(screen.error == nil && !screen.isExporting)
    #expect(await server.requests.last?.url?.query() == "month=2026-12")
  }

  private static func answer(isCustomer: Bool = false) -> FakeServer.Answer {
    .init(
      body: """
        {"month": "2027-01", "currency": "EUR", "total_cents": 30060, "travel_cents": 4200,
         "repair_cents": 25860, "repair_subtotal_cents": 21550, "repair_vat_cents": 4310,
         "net_total_cents": \(isCustomer ? "null" : "29430"),
         "net_travel_cents": \(isCustomer ? "null" : "3570"), "previous_total_cents": 0,
         "previous_net_total_cents": \(isCustomer ? "null" : "20000"),
         "breakdown": {"travel_cents": 3570, "parts_cents": 10860, "labor_cents": 15000,
          "other_cents": 0}, "operations_count": 2,
         "by_establishment": \(isCustomer ? groups : "null"), "by_equipment": null}
        """)
  }

  private static let groups = """
    {"items": [{"id": "e1", "name": "Le Zinc", "detail": "", "total_cents": 30060, "count": 2}],
     "others": {"count": 3, "total_cents": 100}}
    """

  private static func page(_ ids: [String]) -> FakeServer.Answer {
    let items = ids.map {
      """
      {"id": "\($0)", "kind": "TRAVEL", "status": "TO_COLLECT",
       "occurred_at": "2026-12-24T09:40:00.000Z", "establishment_name": "Le Zinc",
       "equipment_name": "Four mixte", "amount_cents": 4200, "net_cents": 3570}
      """
    }
    return .init(body: #"{"items": [\#(items.joined(separator: ","))], "total": 21}"#)
  }
}
