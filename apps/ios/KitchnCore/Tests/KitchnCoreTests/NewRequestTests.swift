import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Nouvelle demande et décisions")
struct NewRequestTests {
  private static let establishments = "GET v1/organizations/o1/establishments"
  private static let equipment = "GET v1/organizations/o1/equipment"
  private static let fee = "GET v1/establishments/e1/travel-fee-estimate"
  private static let create = "POST v1/establishments/e1/service-requests"
  private static let request = "v1/service-requests/r1"

  private let server = FakeServer()
  private let now = Date(timeIntervalSince1970: 1_798_365_600)  // 2026-12-27 à 11:00, à Paris

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    return AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
  }

  /// Formulaire chargé : deux établissements, un four et une armoire froide.
  private func form(draftID: String? = nil) async throws -> NewRequestForm {
    await server.on(Self.establishments, Sample.establishments)
    await server.on(Self.equipment, Sample.equipment(["q1", "q2"]))
    await server.on(Self.create, .init(status: 201, body: #"{"id": "r1"}"#))
    await server.on("POST \(Self.request)/attachments", .init(status: 201, body: "{}"))
    await server.on("POST \(Self.request)/submit", .init(body: "{}"))
    await server.on("GET v1/me/media-capabilities", Sample.capabilities)
    let form = NewRequestForm(
      session: try await session(), organizationID: "o1", draftID: draftID, now: now)
    await form.load()
    return form
  }

  private func last(_ route: String) async throws -> URLRequest {
    let index = try #require(await server.calls.lastIndex(of: route))
    return await server.requests[index]
  }

  private func json(_ request: URLRequest) throws -> [String: Any] {
    let body = try #require(request.httpBody)
    return try #require(try JSONSerialization.jsonObject(with: body) as? [String: Any])
  }

  // MARK: Formulaire

  @Test("établissements archivés absents, équipements de l'établissement, rien de choisi d'office")
  func loading() async throws {
    let form = try await form()
    #expect(form.state == .ready)
    #expect(form.establishments.map(\.id) == ["e1", "e2"])
    #expect(form.equipment.count == 2)
    #expect(form.equipment[0].detail == "Marque · M1 · Cuisine")
    #expect(form.equipmentID == nil)
    let query = try #require(try await last(Self.equipment).url?.query)
    #expect(query.contains("establishment_id=e1") && query.contains("sort=MOST_REQUESTED"))
  }

  @Test("un autre établissement recharge ses équipements ; un seul équipement est choisi d'office")
  func anotherEstablishment() async throws {
    let form = try await form()
    form.equipmentID = "q1"
    await server.on(Self.equipment, Sample.equipment(["q9"]))
    await form.choose(establishment: "e2")
    #expect(form.equipmentID == "q9")
    #expect(!form.isLoadingEquipment)
  }

  @Test("aucun établissement, ou lecture impossible : l'écran le dit")
  func cannotLoad() async throws {
    await server.on(Self.establishments, .init(body: #"{"items": []}"#))
    let form = NewRequestForm(session: try await session(), organizationID: "o1", now: now)
    await form.load()
    #expect(form.state == .noEstablishment)
    await server.cutNetwork()
    await form.load()
    #expect(form.state == .failed(message: APIError.unreachable.message))
  }

  @Test("frais estimés selon l'urgence ; illisibles, ils n'empêchent rien")
  func fee() async throws {
    let form = try await form()
    await server.on(
      Self.fee, .init(body: #"{"travel_fee_cents": 4900, "currency": "EUR"}"#),
      .refusal(422, "zone_not_served"))
    form.urgency = .urgent
    await form.refreshFee()
    #expect(form.travelFee?.filter { !$0.isWhitespace } == "49,00€")
    #expect(try await last(Self.fee).url?.query == "urgency=URGENT")
    await form.refreshFee()
    #expect(form.travelFee == nil)
    #expect(form.error == nil)
  }

  @Test("pannes fréquentes selon l'équipement, ajoutées à la description")
  func symptoms() async throws {
    let form = try await form()
    form.equipmentID = "q1"
    #expect(form.symptoms.first == "Ne refroidit plus")
    form.add(symptom: "Fuite d'eau")
    #expect(form.description == "Fuite d'eau. ")
    form.description = "Depuis ce matin"
    form.add(symptom: "Bruit anormal")
    #expect(form.description == "Depuis ce matin. Bruit anormal. ")
  }

  @Test("saisie incomplète : rien ne part")
  func incomplete() async throws {
    let form = try await form()
    #expect(await form.save(submitting: true) == nil)
    #expect(form.error == "Choisissez l'équipement en panne.")
    form.equipmentID = "q1"
    form.description = "  \n"
    #expect(await form.save(submitting: true) == nil)
    #expect(form.error == "Décrivez la panne en quelques mots.")
    #expect(await server.count(Self.create) == 0)
  }

  @Test("envoi : brouillon, photo, puis envoi aux techniciens, chacun avec sa clé")
  func sending() async throws {
    let form = try await form()
    form.equipmentID = "q1"
    form.description = " Ne refroidit plus. "
    form.add(.photo(UploadedFile(jpeg: Data("image".utf8))))
    #expect(await form.save(submitting: true) == .sent(requestID: "r1"))
    #expect(!form.isSending)

    let draft = try await last(Self.create)
    let body = try json(draft)
    #expect(body["equipment_id"] as? String == "q1")
    #expect(body["urgency"] as? String == "NORMAL")
    #expect(body["description"] as? String == "Ne refroidit plus.")
    #expect(body["scheduled_for"] is NSNull)

    let photo = try await last("POST \(Self.request)/attachments")
    let type = try #require(photo.value(forHTTPHeaderField: "Content-Type"))
    let boundary = try #require(type.split(separator: "=").last)
    let expected =
      "--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.jpg\"\r\n"
      + "Content-Type: image/jpeg\r\n\r\nimage\r\n--\(boundary)--\r\n"
    #expect(String(decoding: try #require(photo.httpBody), as: UTF8.self) == expected)

    let keys = [draft, photo, try await last("POST \(Self.request)/submit")].map {
      $0.value(forHTTPHeaderField: "Idempotency-Key")
    }
    #expect(!keys.contains(nil) && Set(keys).count == 3)
  }

  @Test(
    "demande planifiée : date avec fuseau, de 24 heures à 30 jours, après-demain 9 h par défaut")
  func scheduled() async throws {
    let form = try await form()
    form.equipmentID = "q1"
    form.description = "Entretien."
    form.urgency = .scheduled
    #expect(form.scheduledFor.dayAndTime == "29 décembre à 09:00")
    #expect(form.scheduleRange.lowerBound == now.addingTimeInterval(86400))
    #expect(await form.save(submitting: false) == .keptAsDraft)
    #expect(
      try json(try await last(Self.create))["scheduled_for"] as? String == "2026-12-29T08:00:00Z")
    #expect(await server.count("POST \(Self.request)/submit") == 0)
  }

  @Test("échec en cours d'envoi : le nouvel essai reprend sans rien créer ni joindre deux fois")
  func retry() async throws {
    let form = try await form()
    form.equipmentID = "q1"
    form.description = "Panne."
    form.add(.photo(UploadedFile(jpeg: Data("a".utf8))))
    form.add(.photo(UploadedFile(jpeg: Data("b".utf8))))
    await server.on(
      "POST \(Self.request)/attachments", .init(status: 201, body: "{}"),
      .refusal(422, "file_type_not_allowed", "Format refusé."))
    #expect(await form.save(submitting: true) == nil)
    #expect(form.error == "Format refusé. La demande reste dans vos brouillons.")
    #expect(form.attachedCount == 1 && form.photos.count == 1)
    #expect(!form.canChooseEstablishment)

    form.remove(form.photos[0])
    await server.on("PATCH \(Self.request)", .init(body: #"{"id": "r1"}"#))
    #expect(await form.save(submitting: true) == .sent(requestID: "r1"))
    #expect(await server.count(Self.create) == 1)
    #expect(await server.count("POST \(Self.request)/attachments") == 2)
  }

  @Test("vidéo : jointe après les photos ; un nouvel essai ne la redépose pas")
  func video() async throws {
    let form = try await form()
    form.equipmentID = "q1"
    form.description = "Bruit."
    form.add(.video(try Sample.clip()), notice: "Raccourcie.")
    #expect(form.hasInput && form.videos.first?.notice == "Raccourcie.")
    await server.on(
      "POST \(Self.request)/videos",
      .init(
        status: 201,
        body: #"{"upload_id": "f1", "upload_url": "https://stockage.example.com/depot"}"#))
    await server.on("PUT depot", .init())
    let complete = "POST \(Self.request)/videos/f1/complete"
    await server.on(complete, .init(status: 503), .init(status: 201, body: "{}"))
    await server.on("PATCH \(Self.request)", .init(body: #"{"id": "r1"}"#))
    #expect(await form.save(submitting: true) == nil)
    #expect(form.videos.count == 1)
    #expect(await server.count("POST \(Self.request)/submit") == 0)

    #expect(await form.save(submitting: true) == .sent(requestID: "r1"))
    #expect(form.videos.isEmpty && form.attachedCount == 1)
    #expect(await server.count("PUT depot") == 1)
    let keys = await server.requests.filter { $0.url?.path.hasSuffix("complete") == true }
      .map { $0.value(forHTTPHeaderField: "Idempotency-Key") }
    #expect(keys.count == 2 && keys[0] != nil && keys[0] == keys[1])
  }

  @Test("trois vidéos au plus, comptées dans les dix pièces jointes")
  func tooManyVideos() async throws {
    let form = try await form()
    for _ in 0..<4 { form.add(.video(try Sample.clip())) }
    #expect(form.videos.count == 3 && !form.acceptsVideo)
    #expect(form.error == "3 vidéos au plus par demande.")
    #expect(form.remainingMedia == 7)
    form.remove(form.videos[0])
    #expect(form.acceptsVideo)
  }

  @Test("dix photos au plus")
  func tooManyPhotos() async throws {
    let form = try await form()
    for _ in 0..<12 { form.add(.photo(UploadedFile(jpeg: Data()))) }
    #expect(form.photos.count == 10)
    #expect(form.remainingMedia == 0)
  }

  @Test(
    "brouillon repris : saisie retrouvée, photos déjà jointes comptées, date passée ramenée à demain"
  )
  func resuming() async throws {
    await server.on(
      "GET \(Self.request)",
      Sample.request(status: "DRAFT", urgency: "SCHEDULED", actions: ["submit"], attachments: 2))
    await server.on("GET \(Self.request)/status-history", .init(body: "[]"))
    let form = try await form(draftID: "r1")
    #expect(form.state == .ready)
    #expect(form.equipmentID == "q1")
    #expect(form.description == "Ne refroidit plus.")
    #expect(form.urgency == .scheduled)
    #expect(form.scheduledFor.dayAndTime == "2 janvier à 09:30")
    #expect(form.remainingMedia == 8)
    #expect(!form.canChooseEstablishment)

    let late = NewRequestForm(
      session: try await session(), organizationID: "o1", draftID: "r1",
      now: now.addingTimeInterval(7 * 86400))
    await late.load()
    #expect(late.scheduledFor == late.scheduleRange.lowerBound)
  }

  @Test("demande déjà envoyée par un collègue : elle ne se reprend pas")
  func noLongerDraft() async throws {
    await server.on("GET \(Self.request)", Sample.request(status: "SUBMITTED"))
    await server.on("GET \(Self.request)/status-history", .init(body: "[]"))
    let form = try await form(draftID: "r1")
    #expect(form.state == .failed(message: "Cette demande n'est plus un brouillon."))
  }

  // MARK: Décisions

  private func screen(
    _ actions: [String], then next: FakeServer.Answer = Sample.request(status: "SUBMITTED")
  ) async throws -> RequestScreen {
    await server.on(
      "GET \(Self.request)", Sample.request(status: "NO_TECHNICIAN", actions: actions), next)
    await server.on("GET \(Self.request)/status-history", .init(body: "[]"))
    await server.on(Self.fee, .init(body: #"{"travel_fee_cents": 4200, "currency": "EUR"}"#))
    let screen = RequestScreen(session: try await session(), requestID: "r1")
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

  @Test(
    "relance : prix annoncé avant, même clé après une coupure, puis la demande est suivie de nouveau"
  )
  func relaunch() async throws {
    let screen = try await screen(["relaunch"])
    #expect(try tracking(screen).relaunchFee?.filter { !$0.isWhitespace } == "42,00€")
    let route = "POST \(Self.request)/relaunch"
    await server.on(route, .init(body: "{}"))
    await server.cutNetwork()
    #expect(await !screen.decide(.relaunch))
    #expect(screen.decisionError == APIError.unreachable.message)
    let key = try await last(route).value(forHTTPHeaderField: "Idempotency-Key")
    await server.cutNetwork(false)
    #expect(await screen.decide(.relaunch))
    #expect(try await last(route).value(forHTTPHeaderField: "Idempotency-Key") == key)
    #expect(screen.decisionError == nil)
    #expect(screen.restarts == 1)
    #expect(try tracking(screen).request.status == .submitted)
  }

  @Test("annulation : le motif, facultatif, part sans espaces")
  func cancel() async throws {
    let screen = try await screen(["cancel"], then: Sample.request(status: "CANCELLED"))
    await server.on("POST \(Self.request)/cancel", .init(body: "{}"))
    #expect(await screen.decide(.cancel(reason: " Réparé. ")))
    #expect(
      try json(try await last("POST \(Self.request)/cancel")) as? [String: String]
        == ["reason": "Réparé."])
    #expect(try tracking(screen).request.status == .cancelled)
    #expect(screen.restarts == 0)
    await screen.decide(.cancel(reason: " "))
    #expect(try json(try await last("POST \(Self.request)/cancel")).isEmpty)
  }

  @Test("un technicien a accepté entre-temps : message de l'API, et la demande est relue")
  func conflict() async throws {
    let screen = try await screen(
      ["cancel"], then: Sample.request(status: "SUBMITTED"))
    await server.on(
      "POST \(Self.request)/cancel", .refusal(409, "request_not_cancellable", "Trop tard."))
    #expect(await !screen.decide(.cancel(reason: "")))
    #expect(screen.decisionError == "Trop tard.")
    #expect(try tracking(screen).request.status == .submitted)
  }

  @Test("suppression et réponse à la hausse des frais")
  func deleteAndPrice() async throws {
    let screen = try await screen(["delete", "accept_price_increase"])
    #expect(
      try tracking(screen).details.increasedFee?.filter { !$0.isWhitespace } == "48,00€")
    await server.on("POST \(Self.request)/price-increase/accept", .init(body: "{}"))
    await server.on("POST \(Self.request)/price-increase/decline", .init(body: "{}"))
    await server.on("DELETE \(Self.request)", .init(status: 204))
    #expect(await screen.decide(.acceptPriceIncrease))
    #expect(await screen.decide(.declinePriceIncrease))
    #expect(!screen.isDeleted)
    #expect(await screen.decide(.delete))
    #expect(screen.isDeleted)
  }
}

extension Sample {
  static let establishments = FakeServer.Answer(
    body: """
      {"items": [{"id": "e1", "name": "Le Zinc", "archived_at": null},
       {"id": "e0", "name": "Ancien", "archived_at": "2026-01-01T00:00:00.000Z"},
       {"id": "e2", "name": "Le Zinc Bastille", "archived_at": null}], "total": 3}
      """)

  static func equipment(_ ids: [String]) -> FakeServer.Answer {
    let items = ids.map {
      """
      {"id": "\($0)", "display_name": "Armoire froide", "thermal_class": "COLD", "model": "M1",
       "brand": {"id": "b1", "name": "Marque"}, "custom_brand_name": null,
       "location_in_establishment": "Cuisine"}
      """
    }
    return .init(body: #"{"items": [\#(items.joined(separator: ","))], "total": 2}"#)
  }
}
