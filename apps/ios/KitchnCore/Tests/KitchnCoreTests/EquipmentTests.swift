import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Équipements")
struct EquipmentTests {
  private static let record = "GET v1/equipment/e1"
  private static let documents = "GET v1/equipment/e1/documents"
  private static let typeDetail = "GET v1/catalog/equipment-types/oven"
  private static let libraries = "v1/establishments/s1/libraries"
  private static let list = "GET v1/organizations/o1/equipment"
  private let server = FakeServer()

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    return AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
  }

  private func last(_ route: String) async throws -> URLRequest {
    let index = try #require(await server.calls.lastIndex(of: route))
    return await server.requests[index]
  }

  private func body(_ route: String) async throws -> NSDictionary {
    let data = try #require(try await last(route).httpBody)
    return try #require(try JSONSerialization.jsonObject(with: data) as? NSDictionary)
  }

  private static func sheet(name: String = "null", archived: Bool = false, version: Int = 3)
    -> FakeServer.Answer
  {
    .init(
      body: """
        {"id": "e1", "display_name": "Four mixte", "name": \(name),
         "establishment": {"id": "s1", "name": "Le Zinc"}, "library": {"id": "l1", "name": "Cuisine"},
         "thermal_class": "HOT", "equipment_type": {"id": "oven", "name": "Four mixte"},
         "custom_type_name": null, "brand": {"id": "b1", "name": "Rational"}, "custom_brand_name": null,
         "model": "iCombi", "serial_number": null, "location_in_establishment": null,
         "purchase_date": "2023-04-01", "purchase_date_precision": "MONTH", "warranty_status": "YES",
         "warranty_end_date": "2027-04-01", "power_kw": 18.5, "description": null,
         "attributes": {"levels": 10, "gas": false, "old": "x"},
         "archived_at": \(archived ? #""2026-12-24T09:00:00.000Z""# : "null"), "version": \(version),
         "allowed_actions": \(archived ? #"["restore"]"# : #"["update", "archive", "add_document", "move"]"#)}
        """)
  }

  private static let attributes = FakeServer.Answer(
    body: """
      {"attributes": [
        {"code": "gas", "label": "Au gaz", "value_type": "BOOLEAN", "unit": null,
         "allowed_values": null, "is_required": false},
        {"code": "levels", "label": "Niveaux", "value_type": "NUMBER", "unit": "GN",
         "allowed_values": null, "is_required": true}]}
      """)

  // MARK: Liste

  @Test("liste : établissement choisi, recherche sans accents, dernière lecture gardée hors ligne")
  func equipmentList() async throws {
    await server.on(
      "GET v1/organizations/o1/establishments",
      .init(
        body: """
          {"items": [{"id": "s1", "name": "Le Zinc", "archived_at": null},
            {"id": "s2", "name": "L'Annexe", "archived_at": null}]}
          """))
    await server.on(
      Self.list,
      .init(
        body: """
          {"items": [{"id": "e1", "display_name": "Machine à glaçons", "thermal_class": "COLD",
            "brand": null, "custom_brand_name": "Brema", "model": null,
            "location_in_establishment": "Bar"}]}
          """), .init(body: #"{"items": []}"#))
    let list = EquipmentList(session: try await session(), organizationID: "o1")
    await list.refresh()
    #expect(list.state == .loaded && list.establishmentID == "s1")
    list.search = "glacons brema"
    #expect(list.found.map(\.id) == ["e1"])
    list.search = "four"
    #expect(list.found.isEmpty)

    await server.cutNetwork()
    await list.refresh()
    #expect(list.equipment.count == 1 && list.warning == APIError.unreachable.message)

    await server.cutNetwork(false)
    await list.choose(establishment: "s2")
    #expect(list.state == .loaded && list.equipment.isEmpty && list.warning == nil)
    #expect(try await last(Self.list).url?.query()?.contains("establishment_id=s2") == true)
  }

  // MARK: Fiche

  @Test("fiche : seulement ce qui est renseigné, avec les libellés du catalogue")
  func record() async throws {
    await server.on(Self.record, Self.sheet())
    await server.on(Self.typeDetail, Self.attributes)
    await server.on(
      Self.documents,
      .init(
        body: """
          [{"id": "d1", "kind": "PHOTO", "title": null, "original_name": "a.jpg",
            "mime_type": "image/jpeg"},
           {"id": "d2", "kind": "WARRANTY", "title": null, "original_name": "g.pdf",
            "mime_type": "application/pdf"}]
          """))
    let screen = EquipmentScreen(session: try await session(), equipmentID: "e1")
    await screen.refresh()
    guard case .loaded(let content) = screen.state else {
      Issue.record("Fiche non lue")
      return
    }
    #expect(content.record.place == "Le Zinc · Cuisine · Chaud")
    #expect(
      content.facts.map { "\($0.label) : \($0.value)" } == [
        "Type : Four mixte", "Marque : Rational", "Modèle : iCombi", "Achat : avril 2023",
        "Garantie : Jusqu'au 1 avril 2027", "Puissance : 18,5 kW", "Au gaz : Non",
        "Niveaux : 10 GN",
      ])
    #expect(content.documents?.map(\.isPhoto) == [true, false])
    #expect(content.documents?.last?.title == "Garantie")
    #expect(content.documents?.last?.media.fileExtension == "pdf")
  }

  @Test("fiche : archivage, refus affiché, photo gardée après un échec")
  func changes() async throws {
    await server.on(Self.record, Self.sheet())
    await server.on(Self.typeDetail, Self.attributes)
    await server.on(Self.documents, .init(body: "[]"))
    let screen = EquipmentScreen(session: try await session(), equipmentID: "e1")
    await screen.refresh()

    let photo = UploadedFile(jpeg: Data("image".utf8))
    let upload = "POST v1/equipment/e1/documents"
    await server.on(upload, .refusal(503, "unavailable"), .init(status: 201, body: "{}"))
    await screen.add(photo)
    #expect(screen.pending == photo && screen.error != nil)
    await screen.add(photo)
    #expect(screen.pending == nil && screen.error == nil)
    let sent = try await last(upload)
    #expect(sent.value(forHTTPHeaderField: "Idempotency-Key") == photo.key)
    #expect(String(decoding: sent.httpBody ?? Data(), as: UTF8.self).contains("PHOTO"))

    let pdf = try #require(UploadedFile(pdf: Data("%PDF".utf8), named: "facture \"four\".pdf"))
    await server.on(upload, .refusal(503, "unavailable"), .init(status: 201, body: "{}"))
    await screen.add(pdf, as: .invoice)
    #expect(screen.pending?.isPDF == true)
    await screen.resend()
    #expect(screen.pending == nil)
    let invoice = String(decoding: try await last(upload).httpBody ?? Data(), as: UTF8.self)
    #expect(invoice.contains("INVOICE") && invoice.contains(#"filename="facture four.pdf""#))

    await server.on(
      "POST v1/equipment/e1/archive", .refusal(409, "conflict", "Déjà archivé."),
      Self.sheet(archived: true))
    await screen.setArchived(true)
    #expect(screen.error == "Déjà archivé.")
    await screen.setArchived(true)
    guard case .loaded(let content) = screen.state else {
      Issue.record("Fiche perdue")
      return
    }
    #expect(content.record.isArchived && content.record.canRestore && !content.record.canUpdate)
  }

  @Test("déplacement : les autres rangements, puis la version lue")
  func move() async throws {
    await server.on(Self.record, Self.sheet())
    await server.on(Self.typeDetail, Self.attributes)
    await server.on(Self.documents, .init(body: "[]"))
    let libraries = "GET v1/organizations/o1/libraries"
    await server.on(
      libraries, .refusal(503, "unavailable"),
      .init(
        body: """
          [{"id": "l1", "name": "Cuisine", "establishment_name": "Le Zinc"},
           {"id": "l2", "name": "Bar", "establishment_name": "L'Annexe"}]
          """))
    let screen = EquipmentScreen(session: try await session(), equipmentID: "e1")
    await screen.refresh()
    #expect(await screen.destinations(organizationID: "o1") == nil && screen.error != nil)
    let bar = try #require(await screen.destinations(organizationID: "o1")?.first)
    #expect(bar.place == "L'Annexe · Bar" && screen.error == nil)
    let move = "POST v1/equipment/e1/move"
    await server.on(move, Self.sheet(version: 4))
    await screen.move(to: bar)
    #expect(screen.error == nil && !screen.isChanging)
    #expect(try await body(move) == ["library_id": "l2", "version": 3] as NSDictionary)
  }

  // MARK: Historique

  private static func entry(
    _ id: String, date: String = "null", precision: String = "null", source: String = "DECLARED",
    withdrawal: String? = nil
  ) -> String {
    """
    {"id": "\(id)", "equipment_id": "e1", "source": "\(source)", "kind": "REPAIR",
     "occurred_on": \(date), "occurred_on_precision": \(precision),
     "description": "Compresseur changé", "replaced_parts": null, "document": null,
     "withdrawn_at": \(withdrawal == nil ? "null" : #""2026-12-24T09:00:00.000Z""#),
     "withdrawal_reason": \(withdrawal.map { "\"\($0)\"" } ?? "null"),
     "created_at": "2026-12-01T09:00:00.000Z",
     "allowed_actions": \(source == "DECLARED" && withdrawal == nil ? #"["withdraw"]"# : "[]")}
    """
  }

  @Test("historique : date plus ou moins précise, source, ligne retirée avec son motif")
  func history() async throws {
    let route = "GET v1/equipment/e1/history"
    let entries = [
      Self.entry("h1", date: #""2026-11-03""#, precision: #""DAY""#, source: "VERIFIED"),
      Self.entry("h2", date: #""2023-04-01""#, precision: #""MONTH""#),
      Self.entry("h3", date: #""2020-01-01""#, precision: #""YEAR""#, withdrawal: "Doublon"),
      Self.entry("h4"),
    ]
    await server.on(
      route, .init(body: #"{"items": [\#(entries.joined(separator: ","))], "total": 4}"#),
      .refusal(503, "unavailable"))
    let screen = EquipmentHistoryScreen(session: try await session(), equipmentID: "e1")
    await screen.refresh()
    guard case .loaded(let content) = screen.state else {
      Issue.record("Historique non lu")
      return
    }
    #expect(
      content.entries.map(\.detail) == [
        "3 novembre 2026 · Vérifié par une intervention", "avril 2023", "2020", "Date inconnue",
      ])
    #expect(content.entries.map(\.canWithdraw) == [false, true, false, true])
    #expect(content.entries[2].withdrawal == "Retiré : Doublon" && !content.hasMore)
    #expect(try await last(route).url?.query()?.contains("include_withdrawn=true") == true)
    await screen.refresh()
    #expect(screen.state == .loaded(content) && screen.error != nil)
  }

  @Test("historique : déclaration avec la même clé après une coupure, retrait avec un motif")
  func declareThenWithdraw() async throws {
    let route = "v1/equipment/e1/history"
    await server.on("GET \(route)", .init(body: #"{"items": [\#(Self.entry("h1"))]}"#))
    let screen = EquipmentHistoryScreen(session: try await session(), equipmentID: "e1")
    #expect(await screen.declare(.repair, on: nil, description: "  ", replacedParts: "") == false)
    #expect(screen.error == "Décrivez en quelques mots ce qui s'est passé.")

    let day = try Date("2023-04-01T09:00:00Z", strategy: .iso8601)
    await server.on(
      "POST \(route)", .refusal(503, "unavailable"), .init(status: 201, body: "{}"))
    func declare(_ text: String) async -> Bool {
      await screen.declare(.part, on: day, description: text, replacedParts: " Joint ")
    }
    func key() async throws -> String? {
      try await last("POST \(route)").value(forHTTPHeaderField: "Idempotency-Key")
    }
    #expect(await declare("Joint changé") == false)
    let first = try await key()
    #expect(await declare("Joint changé"))
    #expect(try await key() == first)
    #expect(
      try await body("POST \(route)") == [
        "kind": "PART_REPLACEMENT", "occurred_on": "2023-04-01", "description": "Joint changé",
        "replaced_parts": "Joint",
      ] as NSDictionary)
    // Enregistrée : la même saisie est une nouvelle ligne
    #expect(await declare("Joint changé"))
    #expect(try await key() != first)

    guard case .loaded(let content) = screen.state, let entry = content.entries.first else {
      Issue.record("Historique non relu")
      return
    }
    #expect(await screen.withdraw(entry, reason: " ") == false)
    let withdraw = "POST \(route)/h1/withdraw"
    await server.on(withdraw, .init(body: "{}"))
    #expect(await screen.withdraw(entry, reason: " Doublon "))
    #expect(try await body(withdraw) == ["reason": "Doublon"] as NSDictionary)
  }

  @Test("modification : un champ vidé part à null, avec la version lue")
  func edit() async throws {
    await server.on(Self.record, Self.sheet(name: #""Four du fond""#))
    let update = "PATCH v1/equipment/e1"
    await server.on(
      update, .refusal(409, "version_conflict", "La fiche a changé."), Self.sheet(version: 4))
    let session = try await session()
    let form = EquipmentEditForm(
      session: session, organizationID: "o1",
      record: try await session.api.equipmentRecord("e1"), readCodes: { _ in [] })
    #expect(form.name == "Four du fond" && form.model == "iCombi")
    form.name = "  "
    form.location = " Cuisine "
    #expect(await form.save() == nil)
    #expect(form.error == "La fiche a changé.")
    #expect(await form.save()?.version == 4)
    #expect(
      try await body(update) == [
        "name": NSNull(), "model": "iCombi", "serial_number": NSNull(), "power_kw": 18.5,
        "location_in_establishment": "Cuisine", "description": NSNull(), "version": 3,
      ] as NSDictionary)
  }

  // MARK: Ajout

  private func form(
    libraries: String = #"[{"id": "l1", "name": "Cuisine"}]"#, canCreate: Bool = true
  )
    async throws -> EquipmentForm
  {
    await server.on("GET \(Self.libraries)", .init(body: libraries))
    await server.on(
      "GET v1/catalog/equipment-types",
      .init(
        body: """
          {"items": [{"id": "oven", "name": "Four mixte", "category_id": "c"},
            {"id": "ice", "name": "Machine à glaçons", "category_id": "c"}]}
          """))
    let form = EquipmentForm(
      session: try await session(), organizationID: "o1", establishmentID: "s1",
      canCreateLibrary: canCreate, readCodes: { _ in [] })
    await form.load()
    return form
  }

  @Test("ajout : caractéristiques obligatoires, marque reconnue, même clé après une coupure")
  func add() async throws {
    let form = try await form()
    #expect(form.types(matching: "glacons").map(\.id) == ["ice"])
    #expect(await form.send() == nil)
    #expect(form.error == "Choisissez le type d'équipement.")

    // Écrit à la main, mais connu du catalogue ; ses caractéristiques ne répondent pas tout de suite
    await server.on(Self.typeDetail, .refusal(503, "unavailable"), Self.attributes)
    await form.choose(.custom("four MIXTE"))
    #expect(form.kind?.name == "Four mixte" && form.attributes.isEmpty)
    #expect(await form.send() == nil)
    #expect(form.error == "Renseignez : niveaux.")
    #expect(form.attributes.map(\.title) == ["Niveaux (GN)", "Au gaz"])
    form.values = ["levels": "7,5", "gas": "Oui"]

    await server.on(
      "GET v1/catalog/brands",
      .init(body: #"{"items": [{"id": "b1", "name": "Rational"}, {"id": "b2", "name": "Ratio"}]}"#))
    form.brand = "rat"
    await form.suggestBrands()
    #expect(form.brandSuggestions.map(\.id) == ["b1", "b2"])
    form.brand = "rational"
    await form.suggestBrands()
    #expect(form.brand == "Rational" && form.brandSuggestions.isEmpty)

    form.photo = UploadedFile(jpeg: Data("image".utf8))
    await server.on("POST v1/equipment/e1/documents", .refusal(503, "unavailable"))
    let create = "POST v1/libraries/l1/equipment"
    await server.on(
      create, .refusal(503, "unavailable"), .init(status: 201, body: #"{"id": "e1"}"#))
    #expect(await form.send() == nil)
    let first = try await last(create).value(forHTTPHeaderField: "Idempotency-Key")
    #expect(await form.send() == .init(equipmentID: "e1", count: 1, isPhotoMissing: true))
    #expect(try await last(create).value(forHTTPHeaderField: "Idempotency-Key") == first)
    #expect(
      try await body(create) == [
        "equipment_type_id": "oven", "brand_id": "b1", "attributes": ["levels": 7.5, "gas": true],
      ] as NSDictionary)
  }

  @Test("premier équipement : le rangement est créé ; type libre, plusieurs appareils")
  func firstEquipment() async throws {
    let form = try await form(libraries: "[]")
    #expect(form.state == .ready && form.createsLibrary)
    await form.choose(.custom("Fumoir"))
    #expect(await form.send() == nil)
    #expect(form.error == "Précisez s'il produit du chaud ou du froid.")
    form.thermal = .hot
    form.quantity = 2
    form.serialNumber = "123"
    await server.on(
      "POST \(Self.libraries)", .init(status: 201, body: #"{"id": "l2", "name": "Cuisine"}"#))
    let batch = "POST v1/libraries/l2/equipment/batch"
    await server.on(
      batch, .refusal(503, "unavailable"),
      .init(status: 201, body: #"[{"id": "e1"}, {"id": "e2"}]"#))
    #expect(await form.send() == nil)
    #expect(await form.send() == .init(equipmentID: "e1", count: 2, isPhotoMissing: false))
    #expect(await server.count("POST \(Self.libraries)") == 1)
    #expect(
      try await body(batch) == [
        "common": ["custom_type_name": "Fumoir", "thermal_class": "HOT"],
        "items": [[String: String](), [String: String]()],
      ] as NSDictionary)
  }

  @Test("aucun rangement et pas le droit d'en créer : rien à saisir")
  func noLibrary() async throws {
    #expect(try await form(libraries: "[]", canCreate: false).state == .noLibrary)
  }

  @Test("ajouté depuis une demande, l'équipement y est choisi")
  func addedFromRequest() async throws {
    await server.on(Self.record, Self.sheet())
    await server.on(
      "GET v1/organizations/o1/establishments",
      .init(body: #"{"items": [{"id": "s1", "name": "Le Zinc", "archived_at": null}]}"#))
    let item = """
      {"id": "%", "display_name": "Four", "thermal_class": "HOT", "brand": null,
       "custom_brand_name": null, "model": null, "location_in_establishment": null}
      """
    let one = item.replacing("%", with: "e1")
    await server.on(
      Self.list, .init(body: #"{"items": [\#(one)]}"#),
      .init(body: #"{"items": [\#(one), \#(item.replacing("%", with: "e2"))]}"#))
    await server.on("GET v1/me/media-capabilities", .refusal(503, "unavailable"))
    let session = try await session()
    let record = try await session.api.equipmentRecord("e1")
    let request = NewRequestForm(session: session, organizationID: "o1", equipment: record)
    await request.load()
    #expect(request.state == .ready && request.equipmentID == "e1")
    await request.didAdd(equipmentID: "e2")
    #expect(request.equipmentID == "e2" && request.equipment.count == 2)
  }
}
