import Foundation
import Testing

@testable import KitchnCore

@MainActor
@Suite("Avis reçus")
struct ReviewListTests {
  private static let route = "GET v1/me/reviews"
  private let server = FakeServer()

  private func list() async throws -> ReviewList {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    return ReviewList(
      session: AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1"))))
  }

  private func content(_ list: ReviewList) throws -> ReviewList.Content {
    guard case .loaded(let content) = list.state else { throw APIError.unreadable }
    return content
  }

  @Test("moyennes de l'API, puis la suite sans doublon ; un échec garde la liste")
  func pages() async throws {
    let list = try await list()
    await server.on(
      Self.route, Self.page(["1", "2"], total: 3), .refusal(503, "unavailable"),
      Self.page(["2", "3"], total: 3))
    await list.refresh()
    #expect(try content(list).punctuality == "4,5 / 5" && content(list).competence == "4,0 / 5")
    #expect(try content(list).count == "Sur 3 avis" && content(list).hasMore)
    await list.loadMore()
    #expect(try content(list).items.count == 2 && content(list).warning != nil)
    await list.loadMore()
    #expect(try content(list).items.map(\.id) == ["1", "2", "3"])
    #expect(try content(list).warning == nil && !content(list).hasMore)
  }

  @Test("aucun avis : pas de moyenne")
  func none() async throws {
    let list = try await list()
    await server.on(
      Self.route,
      .init(
        body: """
          {"items": [], "total": 0, "punctuality_average": null, "competence_average": null}
          """))
    await list.refresh()
    #expect(try content(list).items.isEmpty && content(list).punctuality == nil)
  }

  @Test("signalement : l'avis montre aussitôt son suivi")
  func report() async throws {
    let list = try await list()
    await server.on(Self.route, Self.page(["1", "2"], total: 2))
    await list.refresh()
    let route = "POST v1/assignments/m2/review/report"
    await server.on(
      route, .refusal(409, "review_already_reported", "Déjà signalé."),
      .init(body: Self.review("2", isReported: true)))
    let item = try #require(try content(list).items.last)
    #expect(await list.report(item, reason: " ") == false && list.reportError == "Déjà signalé.")
    #expect(await list.report(item, reason: "Injure"))
    #expect(try content(list).items.map(\.received.canReport) == [true, false])
    #expect(try content(list).items.last?.received.reportStatus?.hasPrefix("Signalé le") == true)
  }

  private static func review(_ id: String, isReported: Bool = false) -> String {
    let report = #"{"created_at": "2026-12-22T09:00:00.000Z", "resolution": null}"#
    return """
      {"id": "\(id)", "assignment_id": "m\(id)", "punctuality_rating": 5, "competence_rating": 4,
       "comment": "Rapide.", "comment_hidden": false, "author_first_name": "Camille",
       "created_at": "2026-12-21T09:00:00.000Z", "report": \(isReported ? report : "null"),
       "allowed_actions": [\(isReported ? "" : #""report""#)]}
      """
  }

  private static func page(_ ids: [String], total: Int) -> FakeServer.Answer {
    let items = ids.map { review($0) }.joined(separator: ",")
    return .init(
      body: """
        {"items": [\(items)], "total": \(total), "punctuality_average": 4.5, "competence_average": 4}
        """)
  }
}
