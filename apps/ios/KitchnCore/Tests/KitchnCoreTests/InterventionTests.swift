import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Intervention du technicien")
struct InterventionTests {
  private static let root = "v1/assignments/a1"
  private static let start = "POST \(root)/intervention"
  private static let report = "PUT \(root)/intervention/report"
  private static let complete = "POST \(root)/intervention/complete"
  private static let photos = "POST \(root)/intervention/photos"
  private static let close = "POST \(root)/close"
  private static let history = "GET v1/me/interventions"

  private let server = FakeServer()
  private let locator = FakeLocator()

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on("GET \(Self.root)/messages/unread-count", .init(body: #"{"unread_count": 0}"#))
    return AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
  }

  /// Mission sur place, rapport envoyé, avec le devis et l'intervention donnés.
  private func screen(
    quote: String? = nil, presence: String? = nil, intervention: FakeServer.Answer? = nil
  ) async throws -> (MissionScreen, TravelTracker) {
    let missing = FakeServer.Answer.refusal(404, "not_found")
    await server.on(
      "GET \(Self.root)",
      Sample.mission(travel: true, arrival: "CONFIRMED", presence: presence))
    await server.on(
      "GET \(Self.root)/diagnosis",
      .init(
        body: """
          {"cause_identified": true, "findings": "Résistance hors service.",
           "created_at": "2026-12-24T09:10:00.000Z"}
          """))
    await server.on(
      "GET \(Self.root)/quote", quote.map { Sample.quote(status: $0, actions: "x") } ?? missing)
    await server.on("GET \(Self.root)/intervention", intervention ?? missing)
    let session = try await session()
    let tracker = TravelTracker(session: session, locator: locator, every: .milliseconds(20))
    let screen = MissionScreen(session: session, tracker: tracker, missionID: "a1")
    await screen.refresh()
    return (screen, tracker)
  }

  private func body(_ route: String) async throws -> NSDictionary {
    let index = try #require(await server.calls.lastIndex(of: route))
    let data = try #require(await server.requests[index].httpBody)
    return try #require(try JSONSerialization.jsonObject(with: data) as? NSDictionary)
  }

  // MARK: Démarrage

  @Test("réparation immédiate : démarre sans code")
  func immediateStart() async throws {
    let (screen, _) = try await screen(quote: "ACCEPTED")
    #expect(screen.work?.canStart == true && screen.work?.canClose == false)
    await server.on(Self.start, Self.intervention())
    await screen.perform(.startIntervention)
    #expect(screen.error == nil)
    #expect(screen.work?.intervention?.isOngoing == true)
    #expect(screen.work?.canStart == false)
    #expect(try await body(Self.start) == [:] as NSDictionary)
  }

  @Test("réparation planifiée : le code du client, contrôlé avant l'envoi")
  func scheduledStart() async throws {
    let (screen, _) = try await screen(quote: "SCHEDULED", presence: "NOT_ON_SITE")
    await screen.perform(.startIntervention)
    #expect(screen.error == "Saisissez les quatre chiffres du code du client.")
    #expect(await server.count(Self.start) == 0)
    screen.code = "4821"
    await server.on(Self.start, Self.intervention())
    await screen.perform(.startIntervention)
    #expect(try await body(Self.start) == ["start_code": "4821"] as NSDictionary)
    #expect(screen.code.isEmpty)
  }

  @Test("réparation planifiée : présence partagée à la demande seulement, puis démarrage sans code")
  func presence() async throws {
    let (screen, tracker) = try await screen(quote: "SCHEDULED", presence: "NOT_ON_SITE")
    #expect(tracker.missionID == nil)
    guard case .loaded(let mission, _) = screen.state else {
      Issue.record("mission non lue")
      return
    }
    let positions = "POST \(Self.root)/positions"
    await server.on(
      positions, Sample.mission(travel: true, arrival: "CONFIRMED", presence: "CONFIRMED"))
    tracker.confirmPresence(mission)
    #expect(tracker.isConfirmingPresence)
    locator.send(.position(Position(latitude: 48.85, longitude: 2.37, accuracy: 5)))
    while await server.count(positions) < 2 { try await Task.sleep(for: .milliseconds(5)) }
    // Présence acquise : la position part encore, l'API exige d'être toujours sur place
    #expect(tracker.missionID == "a1")
    let confirmed = try #require(tracker.mission)
    await screen.receive(confirmed)
    #expect(tracker.missionID == "a1")
    await server.on(Self.start, Self.intervention())
    await screen.perform(.startIntervention)
    #expect(try await body(Self.start) == [:] as NSDictionary)
    #expect(tracker.missionID == nil && !tracker.isConfirmingPresence)
  }

  @Test("présence : le partage s'arrête seul")
  func presenceLimit() async throws {
    let session = try await session()
    let tracker = TravelTracker(session: session, locator: locator, every: .milliseconds(10))
    let mission: Mission = try Sample.decoded(
      Sample.mission(travel: true, arrival: "CONFIRMED", presence: "NOT_ON_SITE"))
    tracker.confirmPresence(mission, now: .now.addingTimeInterval(-3600))
    locator.send(.position(Position(latitude: 48.85, longitude: 2.37, accuracy: 5)))
    while tracker.missionID != nil { try await Task.sleep(for: .milliseconds(5)) }
    #expect(await server.count("POST \(Self.root)/positions") == 0)
  }

  // MARK: Photos

  @Test("photo : avec son moment ; un échec se renvoie avec la même clé")
  func addPhoto() async throws {
    let (screen, _) = try await screen(quote: "ACCEPTED", intervention: Self.intervention())
    await server.on(Self.photos, .init(status: 503), Self.intervention(photo: "AFTER"))
    let photo = UploadedFile(jpeg: Data("image".utf8))
    await screen.photos.add(photo, .after)
    #expect(screen.photos.uploads(.after).first?.error != nil)
    #expect(!screen.photos.isUploading)
    await screen.photos.retry(photo.id)
    #expect(screen.photos.uploads.isEmpty)
    let shown = screen.work?.intervention?.photos(.after, missionID: "a1")
    #expect(shown?.map(\.media.path) == ["\(Self.root)/intervention/photos/p1/download"])
    let sent = await server.requests.filter {
      $0.httpMethod == "POST" && $0.url?.path.hasSuffix("photos") == true
    }
    #expect(sent.map { $0.value(forHTTPHeaderField: "Idempotency-Key") } == [photo.key, photo.key])
    let text = String(decoding: try #require(sent.last?.httpBody), as: UTF8.self)
    #expect(text.contains("name=\"kind\"\r\n\r\nAFTER\r\n"))

    await server.on("\(Self.photos)/p1/remove", Self.intervention())
    await screen.photos.remove("p1")
    #expect(screen.work?.intervention?.photos.isEmpty == true)
  }

  // MARK: Compte rendu

  @Test("compte rendu : pièces du devis au départ, champs contrôlés, saisie gardée")
  func form() async throws {
    let session = try await session()
    let report: InterventionReport = try Sample.decoded(
      Self.intervention(), InterventionReport.self)
    let form = InterventionForm(session: session, missionID: "a1", report: report)
    #expect(form.parts.map(\.label) == ["Résistance"])
    #expect(form.parts.map(\.quantity) == ["1,5"])
    await form.send(completing: false)
    #expect(form.errors.count == 2)
    #expect(await server.count(Self.report) == 0)

    form.workDone = " Résistance remplacée. "
    form.isBackInService = true
    form.parts[0].quantity = "0"
    form.addPart()
    let empty = form.parts[1].id
    #expect(form.errors == [.quantity(form.parts[0].id): "Quantité de 0,01 à 9 999."])
    form.parts[0].quantity = "2"

    let again = InterventionForm(session: session, missionID: "a1", report: report)
    #expect(again.workDone == " Résistance remplacée. " && again.parts.map(\.id).contains(empty))
    await server.on(Self.report, Self.intervention())
    await again.send(completing: false)
    #expect(again.outcome == .saved)
    #expect(
      try await body(Self.report)
        == [
          "work_done": "Résistance remplacée.", "back_in_service": true,
          "replaced_parts": [["label": "Résistance", "quantity": 2]],
        ] as NSDictionary)
    #expect(await server.count(Self.complete) == 0)
    #expect(
      InterventionForm(session: session, missionID: "a1", report: report).workDone.isEmpty)
  }

  @Test("fin : le compte rendu d'abord, puis la clôture avec la même clé d'un essai à l'autre")
  func completion() async throws {
    let session = try await session()
    let form = InterventionForm(
      session: session, missionID: "a1",
      report: try Sample.decoded(Self.intervention(), InterventionReport.self))
    form.workDone = "Fait."
    form.isBackInService = false
    await server.on(Self.report, Self.intervention())
    await server.on(Self.complete, .init(status: 503), Self.intervention())
    await form.send(completing: true)
    #expect(form.outcome == nil && form.error != nil)
    await form.send(completing: true)
    #expect(form.outcome == .completed)
    #expect(
      await server.calls.suffix(4) == [Self.report, Self.complete, Self.report, Self.complete])
    let keys = await server.requests.filter { $0.url?.path.hasSuffix("complete") == true }
      .map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
    #expect(keys[0] != nil && keys[0] == keys[1])
  }

  @Test("sans devis : la mission se clôture avec le rapport")
  func closeWithReport() async throws {
    let (screen, _) = try await screen()
    #expect(screen.work?.canClose == true && screen.work?.canStart == false)
    await server.on(Self.close, .init(body: "{}"))
    await screen.perform(.close)
    #expect(screen.state == .ended)
    let (waiting, _) = try await self.screen(quote: "SUBMITTED")
    #expect(waiting.work?.canClose == false)
    let (expired, _) = try await self.screen(quote: "EXPIRED")
    #expect(expired.work?.canClose == true)
  }

  // MARK: Historique

  @Test("historique : par pages, sans doublon, et gardé si la suite échoue")
  func pastMissions() async throws {
    let first = (1...20).map { Self.past("m\($0)") }
    await server.on(
      Self.history, Self.page(first), .init(status: 503),
      Self.page([Self.past("m20"), Self.past("m21", outcome: "REPORT_ONLY")]))
    let list = PastMissionList(session: try await session())
    await list.refresh()
    await list.loadMore()
    guard case .loaded(let content) = list.state else {
      Issue.record("liste non lue")
      return
    }
    #expect(content.missions.count == 20 && content.warning != nil)
    await list.loadMore()
    guard case .loaded(let all) = list.state else { return }
    #expect(all.missions.count == 21 && !all.hasMore && all.warning == nil)
    #expect(all.missions.last?.outcome == "Clôturée avec le rapport")
    #expect(all.missions.first?.completed == "Terminée le 20 décembre 2026")
  }

  @Test("mission terminée : une partie illisible est signalée, les autres s'affichent")
  func pastMission() async throws {
    _ = try await screen(quote: "ACCEPTED", intervention: Self.intervention(photo: "BEFORE"))
    await server.on("GET \(Self.root)/diagnosis", .init(status: 503))
    await server.on("GET \(Self.root)/review", .init(body: #"{"review": null}"#))
    let screen = PastMissionScreen(
      session: try await session(),
      mission: try Sample.decoded(.init(body: Self.past("a1")), PastMission.self))
    await screen.refresh()
    #expect(screen.isIncomplete)
    #expect(screen.details?.diagnosis == nil && screen.details?.quote != nil)
    #expect(screen.photos(.before).count == 1 && screen.photos(.after).isEmpty)
    #expect(screen.details?.review == nil)
  }

  @Test("avis reçu : signalé une fois, puis suivi")
  func reportReview() async throws {
    _ = try await screen()
    await server.on("GET \(Self.root)/review", .init(body: #"{"review": \#(Self.review())}"#))
    let screen = PastMissionScreen(
      session: try await session(),
      mission: try Sample.decoded(.init(body: Self.past("a1")), PastMission.self))
    await screen.refresh()
    #expect(screen.details?.review?.canReport == true)
    #expect(screen.details?.review?.reportStatus == nil)
    let report = "POST \(Self.root)/review/report"
    await server.on(report, .init(status: 503), .init(body: Self.review(isReported: true)))
    #expect(await !screen.reportReview(reason: ""))
    #expect(screen.reportError != nil)
    #expect(await screen.reportReview(reason: " Insultes "))
    #expect(try await body(report) == ["reason": "Insultes"])
    #expect(screen.details?.review?.canReport == false && screen.reportError == nil)
    #expect(
      screen.details?.review?.reportStatus
        == "Signalé le 22 décembre 2026, en attente de l'administration.")
  }

  // MARK: Réponses

  private static func review(isReported: Bool = false) -> String {
    let report = #"{"created_at": "2026-12-22T09:00:00.000Z", "resolution": null}"#
    return """
      {"punctuality_rating": 1, "competence_rating": 2, "comment": "Non.", "comment_hidden": false,
       "author_first_name": "Camille", "created_at": "2026-12-21T09:00:00.000Z",
       "report": \(isReported ? report : "null"),
       "allowed_actions": [\(isReported ? "" : #""report""#)]}
      """
  }

  private static func intervention(photo: String? = nil) -> FakeServer.Answer {
    let photos = photo.map {
      #"{"id": "p1", "kind": "\#($0)", "mime_type": "image/jpeg", "expired": false}"#
    }
    return .init(
      body: """
        {"started_at": "2026-12-24T09:40:00.000Z", "completed_at": null, "work_done": null,
         "back_in_service": null, "remark": null, "photos": [\(photos ?? "")],
         "replaced_parts": [{"label": "Résistance", "reference": null, "quantity": 1.5}],
         "allowed_actions": ["save_report", "add_photo"]}
        """)
  }

  private static func past(_ id: String, outcome: String = "INTERVENTION") -> String {
    """
    {"id": "\(id)", "assigned_at": "2026-12-20T08:00:00.000Z",
     "completed_at": "2026-12-20T16:00:00.000Z", "technician_fee_cents": 3570,
     "outcome": "\(outcome)", "equipment_name": "Four mixte", "description": "Ne chauffe plus.",
     "place": {"name": "Le Zinc", "kind": "RESTAURANT", "address_line1": "12 rue des Lilas",
      "address_line2": null, "postal_code": "75011", "city": "Paris"}}
    """
  }

  private static func page(_ items: [String]) -> FakeServer.Answer {
    .init(body: #"{"items": [\#(items.joined(separator: ","))], "total": 21}"#)
  }
}
