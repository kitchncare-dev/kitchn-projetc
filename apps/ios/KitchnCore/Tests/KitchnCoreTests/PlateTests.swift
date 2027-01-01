import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Plaque signalétique")
struct PlateTests {
  private static let route = "POST v1/organizations/o1/equipment-plate-readings"
  private static let photo = UploadedFile(jpeg: Data("plaque".utf8))
  private let server = FakeServer()

  private func form(codes: [String] = []) async throws -> EquipmentForm {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on(
      "GET v1/establishments/s1/libraries", .init(body: #"[{"id": "l1", "name": "Cuisine"}]"#))
    await server.on(
      "GET v1/catalog/equipment-types",
      .init(body: #"{"items": [{"id": "oven", "name": "Four mixte", "category_id": "c"}]}"#))
    await server.on("GET v1/catalog/equipment-types/oven", .init(body: #"{"attributes": []}"#))
    let form = EquipmentForm(
      session: AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1"))),
      organizationID: "o1", establishmentID: "s1", canCreateLibrary: true, readCodes: { _ in codes }
    )
    await form.load()
    return form
  }

  private static func reading(
    model: String = #""LM100DE""#, serial: String = #""E11SJ23O8""#
  ) -> FakeServer.Answer {
    .init(
      body: """
        {"brand_id": "b1", "brand_name": "Rational", "equipment_type_id": "oven",
         "equipment_type_name": "Four mixte", "model": \(model), "serial_number": \(serial),
         "power_kw": 18.9,
         "plate_details": [{"label": "Tension", "value": "400 V"}, {"label": "Gaz", "value": "G20"},
                           {"label": "Poids", "value": "127 kg"}]}
        """)
  }

  private func last(_ route: String) async throws -> URLRequest {
    let index = try #require(await server.calls.lastIndex(of: route))
    return await server.requests[index]
  }

  private func json(_ route: String) async throws -> NSDictionary {
    let data = try #require(try await last(route).httpBody)
    return try #require(try JSONSerialization.jsonObject(with: data) as? NSDictionary)
  }

  private struct Case: Decodable {
    let text: String
    let brand: String?
    let model: String?
    let serial: String?
    let raw: String?
  }

  @Test("un code donne les mêmes champs que sur le site")
  func codes() throws {
    let file = try #require(Bundle.module.url(forResource: "plate-codes", withExtension: "json"))
    let cases = try JSONDecoder().decode([Case].self, from: Data(contentsOf: file))
    #expect(cases.count > 15)
    for item in cases {
      var expected = PlateCode()
      (expected.brand, expected.model) = (item.brand, item.model)
      (expected.serial, expected.raw) = (item.serial, item.raw)
      #expect(PlateCode(item.text) == expected, "\(item.text)")
    }
  }

  @Test("un code complet suffit : la photo n'est pas envoyée")
  func completeCode() async throws {
    let form = try await form(codes: ["Marque: Hoshizaki\nModèle: IM-45CNE\nS/N: F02317K"])
    #expect(form.asksForPlate && !form.hasInput)
    form.scan(Self.photo)
    form.passPlate()
    await form.plate.finish()
    #expect(form.plate.status == .read && form.hasInput && !form.asksForPlate)
    #expect([form.brand, form.model, form.serialNumber] == ["Hoshizaki", "IM-45CNE", "F02317K"])
    #expect(await server.count(Self.route) == 0)
  }

  @Test("texte lu : champs vides remplis, champ saisi gardé, code sans libellé qui corrige")
  func reading() async throws {
    let form = try await form(codes: ["E11SJ2308"])
    await server.on(Self.route, Self.reading())
    form.model = "SCC 101"
    form.scan(Self.photo)
    #expect(form.plate.status == .reading)
    await form.plate.finish()
    #expect(form.plate.status == .read)
    #expect([form.brand, form.serialNumber, form.power] == ["Rational", "E11SJ2308", "18,9"])
    #expect(form.model == "SCC 101" && form.plateSuggestion(for: .model) == "LM100DE")
    #expect(form.isFromPlate(.serial) && !form.isFromPlate(.model))

    form.serialNumber = "X"
    #expect(!form.isFromPlate(.serial))
    form.usePlateSuggestion(for: .model)
    #expect(form.model == "LM100DE" && form.plateSuggestion(for: .model) == nil)
    #expect(form.isFromPlate(.model))
    while form.kind == nil { await Task.yield() }
    #expect(form.kind?.name == "Four mixte" && form.isFromPlate(.type))
  }

  @Test("type que l'iPhone ne connaît pas : rien n'est choisi ni annoncé")
  func unknownType() async throws {
    let form = try await form()
    await server.on(
      Self.route,
      .init(
        body: """
          {"brand_id": null, "brand_name": null, "equipment_type_id": "new",
           "equipment_type_name": "Fumoir", "model": null, "serial_number": null, "power_kw": null}
          """))
    form.scan(Self.photo)
    await form.plate.finish()
    #expect(form.kind == nil && !form.isFromPlate(.type))
  }

  @Test("lecture refusée, limite, rien de lisible : la saisie continue")
  func failures() async throws {
    let form = try await form()
    await server.on(
      Self.route, .refusal(503, "plate_reader_unavailable"), .refusal(429, "too_many_requests"),
      .init(
        body: """
          {"brand_id": null, "brand_name": null, "equipment_type_id": null,
           "equipment_type_name": null, "model": null, "serial_number": null, "power_kw": null}
          """))
    for status in [PlateScan.Status.unavailable, .limit, .empty] {
      form.scan(Self.photo)
      await form.plate.finish()
      #expect(form.plate.status == status && form.plate.message != nil)
    }
    #expect(form.plate.photo == Self.photo && form.error == nil)
    form.plate.clear()
    #expect(form.plate.photo == nil && form.plate.status == .idle)
  }

  @Test("photo retirée pendant la lecture : la réponse arrivée après ne remplit rien")
  func cleared() async throws {
    let form = try await form()
    await server.on(Self.route, Self.reading())
    form.scan(Self.photo)
    form.plate.clear()
    await form.plate.finish()
    #expect(form.brand.isEmpty && form.plate.status == .idle)
  }

  @Test("ajout : plaque jointe avec sa nature ; puissance illisible refusée avant l'envoi")
  func add() async throws {
    let form = try await form(codes: ["Marque: Brema\nModèle: CB 184\nS/N: 42"])
    form.scan(Self.photo)
    await form.plate.finish()
    await form.choose(.custom("Four mixte"))
    form.power = "fort"
    #expect(await form.send() == nil)
    #expect(form.error == PowerInput.refusal)
    form.power = "0,35"
    let create = "POST v1/libraries/l1/equipment"
    let documents = "POST v1/equipment/e1/documents"
    await server.on(create, .init(status: 201, body: #"{"id": "e1"}"#))
    await server.on(documents, .init(status: 201, body: "{}"))
    #expect(await form.send() == .init(equipmentID: "e1", count: 1, isPhotoMissing: false))
    #expect(
      try await json(create) == [
        "equipment_type_id": "oven", "custom_brand_name": "Brema", "model": "CB 184",
        "serial_number": "42", "power_kw": 0.35,
      ] as NSDictionary)
    let upload = try await last(documents).httpBody ?? Data()
    #expect(String(decoding: upload, as: UTF8.self).contains("SERIAL_PLATE"))
  }

  @Test(
    "autres informations : corrigées, retirées, puis enregistrées ; une nouvelle photo garde la saisie"
  )
  func details() async throws {
    let form = try await form(codes: [])
    await server.on(Self.route, Self.reading(), Self.reading())
    form.scan(Self.photo)
    await form.plate.finish()
    #expect(form.plate.details.map(\.label) == ["Tension", "Gaz", "Poids"])
    form.plate.setValue("230 V", of: "Tension")
    form.scan(Self.photo)
    await form.plate.finish()
    #expect(form.plate.details.map(\.value) == ["230 V", "G20", "127 kg"])
    form.plate.setValue(" ", of: "Gaz")
    form.plate.removeDetail("Poids")
    #expect(form.plate.details.map(\.label) == ["Tension", "Gaz"])
    // Le champ de la ligne retirée peut encore être relu, ou écrit, avant de quitter l'écran
    #expect(form.plate.value(of: "Poids").isEmpty)
    form.plate.setValue("127 kg", of: "Poids")
    #expect(form.plate.details.count == 2)

    await form.choose(.custom("Four mixte"))
    let create = "POST v1/libraries/l1/equipment"
    await server.on(create, .init(status: 201, body: #"{"id": "e1"}"#))
    await server.on("POST v1/equipment/e1/documents", .init(status: 201, body: "{}"))
    #expect(await form.send() != nil)
    #expect(
      try await json(create)["plate_details"] as? [[String: String]] == [
        ["label": "Tension", "value": "230 V"]
      ])
  }

  @Test("fiche : marque du catalogue proposée, plaque jointe une fois, puis la marque changée part")
  func edit() async throws {
    let record = """
      {"id": "e1", "display_name": "Four", "name": null,
       "establishment": {"id": "s1", "name": "Le Zinc"}, "library": {"id": "l1", "name": "Cuisine"},
       "thermal_class": "HOT", "equipment_type": null, "custom_type_name": "Four", "brand": null,
       "custom_brand_name": "Ratio", "model": null, "serial_number": null,
       "location_in_establishment": null, "purchase_date": null, "purchase_date_precision": null,
       "warranty_status": "UNKNOWN", "warranty_end_date": null, "power_kw": null, "description": null,
       "attributes": {}, "archived_at": null, "version": 3, "allowed_actions": ["update"]}
      """
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on("GET v1/equipment/e1", .init(body: record))
    await server.on(Self.route, Self.reading(serial: "null"))
    let session = AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
    let form = EquipmentEditForm(
      session: session, organizationID: "o1",
      record: try await session.api.equipmentRecord("e1"), readCodes: { _ in [] })
    form.scan(Self.photo)
    await form.plate.finish()
    #expect(form.model == "LM100DE" && form.power == "18,9" && form.serialNumber.isEmpty)
    #expect(form.brand == "Ratio" && form.plateSuggestion(for: .brand) == "Rational")
    form.usePlateSuggestion(for: .brand)

    let documents = "POST v1/equipment/e1/documents"
    let update = "PATCH v1/equipment/e1"
    await server.on(documents, .init(status: 201, body: "{}"))
    await server.on(update, .refusal(503, "unavailable"), .init(body: record))
    #expect(await form.save() == nil)
    #expect(await form.save() != nil)
    let calls = await server.calls
    let requests = await server.requests
    let keys = zip(calls, requests).filter { $0.0 == documents }
      .map { $0.1.value(forHTTPHeaderField: "Idempotency-Key") }
    #expect(keys == [Self.photo.key, Self.photo.key])
    #expect(
      try await json(update) == [
        "name": NSNull(), "brand_id": "b1", "custom_brand_name": NSNull(), "model": "LM100DE",
        "serial_number": NSNull(), "power_kw": 18.9, "location_in_establishment": NSNull(),
        "description": NSNull(), "version": 3,
        "plate_details": [
          ["label": "Tension", "value": "400 V"], ["label": "Gaz", "value": "G20"],
          ["label": "Poids", "value": "127 kg"],
        ],
      ] as NSDictionary)
  }
}
