import Foundation
import Testing

@testable import KitchnCore

@MainActor
@Suite("Dossier du technicien")
struct DossierTests {
  private static let profile = "GET v1/me/technician-profile"
  private static let types = "GET v1/technician-document-types"
  private static let upload = "POST v1/me/technician-profile/documents"
  private let server = FakeServer()

  private func screen(_ profiles: FakeServer.Answer...) async throws -> DossierScreen {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on(Self.profile, answers: profiles)
    await server.on(Self.types, Self.catalog)
    let session = AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1")))
    let screen = DossierScreen(session: session)
    await screen.refresh()
    return screen
  }

  private func content(_ screen: DossierScreen) throws -> DossierScreen.Content {
    guard case .loaded(let content) = screen.state else { throw APIError.unreadable }
    return content
  }

  @Test("pièces rangées par type : exigées, puis facultatives ; un type retiré ne se voit pas")
  func items() async throws {
    let screen = try await screen(
      Self.answer(
        documents: [
          Self.proof("d1", "KBIS", status: "ACCEPTED"),
          Self.proof("d2", "INSURANCE", status: "REJECTED", reason: "Illisible"),
          Self.proof("d3", "TRAINING", expires: "2026-12-30", soon: true),
          Self.proof("d4", "KBIS", archived: true),
        ]))
    let content = try content(screen)
    #expect(content.required.map(\.type.label) == ["Kbis", "Assurance"])
    #expect(content.required.map(\.needsProof) == [false, true])
    #expect(content.required[0].proofs.map(\.id) == ["d1"])
    #expect(content.required[1].proofs[0].detail == "Refusé : Illisible")
    #expect(content.optional.map(\.type.label) == ["Formation", "Qualification"])
    #expect(content.optional[0].needsProof)
    #expect(
      content.optional[0].proofs[0].detail
        == "En attente de vérification · expire bientôt, le 30 décembre 2026")
    #expect(content.dossier.companyProblem?.hasPrefix("SIRET valide obligatoire") == true)
  }

  @Test("dépôt : date exigée, puis fichier, type et date envoyés avec la même clé")
  func uploadProof() async throws {
    let screen = try await screen(Self.answer())
    let insurance = try content(screen).required[1].type
    let file = try #require(UploadedFile(pdf: Data("%PDF".utf8), named: "assurance.pdf"))
    #expect(await screen.upload(file, as: insurance, expiresOn: nil) == false)
    #expect(screen.error != nil)

    let day = try Date("2027-12-31T11:00:00Z", strategy: .iso8601)
    await server.on(
      Self.upload, .refusal(422, "document_expired", "Document expiré."),
      .init(status: 201, body: "{}"))
    #expect(await screen.upload(file, as: insurance, expiresOn: day) == false)
    #expect(screen.error == "Document expiré.")
    #expect(await screen.upload(file, as: insurance, expiresOn: day))
    #expect(screen.error == nil)
    let index = try #require(await server.calls.lastIndex(of: Self.upload))
    let sent = await server.requests[index]
    #expect(sent.value(forHTTPHeaderField: "Idempotency-Key") == file.key)
    let body = String(decoding: sent.httpBody ?? Data(), as: UTF8.self)
    for part in ["name=\"document_type\"", "INSURANCE", "name=\"expires_on\"", "2027-12-31"] {
      #expect(body.contains(part))
    }
    #expect(await server.count(Self.profile) == 2)
  }

  @Test("retrait et envoi : le dossier est relu ; un refus s'affiche")
  func removeThenSubmit() async throws {
    let screen = try await screen(
      Self.answer(documents: [Self.proof("d1", "KBIS")], actions: #""submit""#),
      Self.answer(status: "SUBMITTED"))
    let proof = try #require(try content(screen).required[0].proofs.first)
    #expect(try proof.canRemove && content(screen).dossier.canSubmit)
    await server.on(
      "POST v1/me/technician-profile/documents/d1/archive", .refusal(409, "conflict", "Accepté."))
    await screen.remove(proof)
    #expect(screen.error == "Accepté." && !screen.isChanging)
    await server.on("POST v1/me/technician-profile/submit", .init(body: "{}"))
    await screen.submit()
    #expect(try content(screen).dossier.title == "Dossier envoyé" && screen.error == nil)
  }

  @Test(
    "pièce expirée : le délai avant l'arrêt des demandes ; membre d'une équipe : rien à fournir")
  func complianceAndTeam() async throws {
    let late = try await screen(
      Self.answer(status: "ACCEPTED", compliance: "GRACE_PERIOD", deadline: "2027-01-03"))
    #expect(try content(late).dossier.warning?.contains("avant le 3 janvier 2027") == true)
    let member = try await screen(Self.answer(status: "ACCEPTED", isMember: true))
    #expect(try content(member).dossier.isTeamMember && content(member).required.isEmpty)
    #expect(try content(member).dossier.warning == nil)
  }

  // MARK: Réponses

  private static let catalog = FakeServer.Answer(
    body: "["
      + [
        ("KBIS", "Kbis", true, false, true), ("INSURANCE", "Assurance", true, true, true),
        ("QUALIFICATION", "Qualification", false, false, true),
        ("TRAINING", "Formation", false, true, true), ("OLD", "Ancien", true, false, false),
      ].enumerated().map { position, type in
        """
        {"id": "\(position)", "code": "\(type.0)", "label": "\(type.1)", "description": null,
         "is_required": \(type.2), "requires_expiry": \(type.3), "is_active": \(type.4),
         "position": \(position)}
        """
      }.joined(separator: ",") + "]")

  private static func proof(
    _ id: String, _ type: String, status: String = "PENDING", reason: String? = nil,
    expires: String? = nil, soon: Bool = false, archived: Bool = false
  ) -> String {
    func text(_ value: String?) -> String { value.map { "\"\($0)\"" } ?? "null" }
    return """
      {"id": "\(id)", "document_type": "\(type)", "original_name": "piece.pdf",
       "mime_type": "application/pdf", "expires_on": \(text(expires)), "is_expired": false,
       "expires_soon": \(soon), "status": "\(status)", "rejection_reason": \(text(reason)),
       "archived_at": \(text(archived ? "2026-12-01T09:00:00.000Z" : nil)),
       "allowed_actions": ["download", "archive"]}
      """
  }

  private static func answer(
    status: String = "DRAFT", documents: [String] = [], actions: String = #""upload_document""#,
    compliance: String = "OK", deadline: String? = nil, isMember: Bool = false
  ) -> FakeServer.Answer {
    .init(
      body: """
        {"organization": {"legal_name": "Froid Service", "trade_name": null, "siret": null,
          "address_line1": "4 rue des Artisans", "address_line2": null, "postal_code": "69007",
          "city": "Lyon"}, "verification_status": "\(status)", "submitted_at": null,
         "decision_reason": null, "documents": [\(documents.joined(separator: ","))],
         "missing_requirements": [
          {"field": "documents.INSURANCE", "message": "Assurance : à déposer"},
          {"field": "siret", "message": "SIRET valide obligatoire"}],
         "compliance": {"status": "\(compliance)",
          "deadline": \(deadline.map { "\"\($0)\"" } ?? "null")},
         "allowed_actions": [\(actions)], "team_member": \(isMember)}
        """)
  }
}
