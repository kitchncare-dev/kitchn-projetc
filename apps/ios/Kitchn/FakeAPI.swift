#if DEBUG
  import Foundation
  import KitchnCore
  import Synchronization
  import UIKit

  extension APIClient {
    static func fake(_ scenario: FakeAPI.Scenario) -> APIClient {
      APIClient(
        baseURL: URL(filePath: "/"),
        tokens: MemoryTokenStore(isSignedIn: scenario.isSignedIn),
        transport: FakeAPI(scenario: scenario))
    }
  }

  /// Réponses simulées des parcours : données inventées, aucun appel au réseau.
  struct FakeAPI: HTTPTransport {
    enum Scenario: String {
      /// Personne non connectée ; les identifiants sont acceptés
      case signedOut
      /// Personne non connectée ; les identifiants sont refusés
      case refused
      /// Restaurateur avec des demandes
      case signedIn
      /// Restaurateur qui vient de recevoir un devis
      case quoteReceived
      /// Restaurateur dont la réparation est à planifier
      case quoteToSchedule
      /// Restaurateur sans aucune demande
      case newCustomer
      /// Technicien en ligne, avec une proposition en attente
      case technician
      /// Technicien sur place, devis accepté : réparation à démarrer
      case technicianRepair
      case offline
      /// Compte créé par une société, mot de passe provisoire
      case provisional
      /// Restaurateur avec une nouvelle version des conditions à accepter
      case terms

      var isTechnician: Bool { self == .technician || self == .technicianRepair }
      var isSignedIn: Bool { self != .signedOut && self != .refused }
    }

    let scenario: Scenario
    private let trip: Trip

    /// Photo « choisie » pendant un parcours ; `nil` hors d'un parcours
    static var pickedPhoto: UploadedFile? {
      guard ProcessInfo.processInfo.environment["KITCHN_FAKE_API"] != nil else { return nil }
      return UploadedFile(jpeg: FakeData.photo())
    }

    init(scenario: Scenario) {
      self.scenario = scenario
      trip = Trip(step: scenario == .technicianRepair ? .agreed : .accepted)
    }

    func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
      if scenario == .offline { throw URLError(.notConnectedToInternet) }
      if request.url?.host() == "images.invalid" { return (FakeData.photo(), 200) }
      switch request.url?.path().split(separator: "/").suffix(2).joined(separator: "/") {
      case "auth/login" where scenario == .refused:
        return answer(#"{"detail": "Refus.", "code": "invalid_credentials"}"#, status: 401)
      case "auth/login", "auth/refresh":
        return answer(
          #"{"access_token": "acces", "refresh_token": "renouvellement", "expires_in": 600}"#)
      case "v1/me":
        return answer(
          """
          {"id": "1", "email": "camille@example.com", "email_verified": true, "first_name": "Camille",
           "last_name": "Durand", "provisional_account": \(scenario == .provisional),
           "pending_legal_document_ids": [\(mustAcceptTerms ? "\"terms\"" : "")]}
          """)
      case "legal-documents/current": return answer(FakeData.legalDocuments)
      case "me/legal-acceptances":
        // Ce scénario n'a pas de mission : son avancement sert à retenir l'acceptation
        trip.move(to: .onTheWay)
        return answer("", status: 204)
      case "me/organizations":
        return answer(
          """
          {"items": [\(scenario.isTechnician ? FakeData.technician : FakeData.customer)]}
          """)
      case "technician-profile/presence", "technician-profile/online-status":
        return answer(FakeData.online)
      case "me/offers":
        let isPending = request.url?.query()?.contains("PENDING") == true
        return answer(#"{"items": [\#(isPending ? FakeData.offer("PENDING") : "")], "total": 1}"#)
      case "offers/1": return answer(FakeData.offer("PENDING"))
      case "1/accept": return answer(FakeData.offer("ACCEPTED"))
      case "me/assignments":
        let isClosed = trip.step == .closed
        return answer(#"{"items": [\#(isClosed ? "" : FakeData.mission(trip.step))]}"#)
      case "assignments/1" where trip.step < .closed: return answer(FakeData.mission(trip.step))
      case "1/start-travel":
        trip.move(to: .onTheWay)
        return answer(FakeData.mission(trip.step))
      case "1/arrival-code":
        trip.move(to: .onSite)
        return answer(FakeData.mission(trip.step))
      case "1/positions": return answer(FakeData.mission(trip.step))
      case "1/diagnosis" where request.httpMethod == "POST":
        trip.move(to: .reported)
        return answer(FakeData.diagnosis, status: 201)
      case "1/diagnosis" where trip.step >= .reported: return answer(FakeData.diagnosis)
      case "1/quote" where request.httpMethod == "POST":
        trip.move(to: .quoted)
        return answer(FakeData.sentQuote, status: 201)
      case "1/quote" where trip.step >= .agreed:
        return answer(FakeData.quote("ACCEPTED", history: FakeData.received, actions: ""))
      case "1/quote" where trip.step >= .quoted: return answer(FakeData.sentQuote)
      case "1/intervention" where request.httpMethod == "POST":
        trip.move(to: .started)
        return answer(FakeData.startedIntervention, status: 201)
      case "1/intervention" where trip.step == .started:
        return answer(FakeData.startedIntervention)
      case "1/intervention" where trip.step == .closed: return answer(FakeData.report)
      case "intervention/report": return answer(FakeData.startedIntervention)
      case "intervention/complete":
        trip.move(to: .closed)
        return answer(FakeData.report)
      case "me/interventions": return answer(FakeData.pastMissions)
      case "1/review": return answer(FakeData.receivedReview)
      case "me/finances", "1/finances": return answer(FakeData.finances)
      case "finances/operations": return answer(FakeData.financeOperations)
      case "technician-profile/coverage", "technician-profile/availability":
        return answer(FakeData.coverage)
      case "catalog/categories": return answer(FakeData.categories)
      case "catalog/equipment-types": return answer(FakeData.equipmentTypes)
      case "1/technicians": return answer(FakeData.team)
      case "1/establishments": return answer(FakeData.establishments)
      case "1/equipment" where request.httpMethod == "POST":
        return answer(#"{"id": "2"}"#, status: 201)
      case "equipment/1": return answer(FakeData.equipmentRecord)
      case "1/documents": return answer(FakeData.equipmentDocuments)
      // Photo de la plaque, jointe à la fiche qui vient d'être ajoutée
      case "2/documents" where request.httpMethod == "POST": return answer("{}", status: 201)
      case "1/equipment-plate-readings":
        return answer(
          """
          {"brand_id": "1", "brand_name": "Rational", "equipment_type_id": null,
           "equipment_type_name": null, "model": "LM100DE", "serial_number": "E11SJ23082904512",
           "power_kw": 18.9,
           "plate_details": [{"label": "Tension", "value": "400 V"},
                             {"label": "Poids", "value": "127 kg"}]}
          """)
      case "1/libraries": return answer(#"[{"id": "1", "name": "Cuisine"}]"#)
      case "1/history" where request.httpMethod == "POST": return answer("{}", status: 201)
      case "1/history": return answer(FakeData.equipmentHistory)
      case "me/technician-profile": return answer(FakeData.dossier)
      case "v1/technician-document-types": return answer(FakeData.proofTypes)
      case "technician-profile/documents": return answer("{}", status: 201)
      case "me/reviews": return answer(FakeData.receivedReviews)
      case "1/team-offers": return answer(FakeData.teamOffers)
      case "1/team-assignments": return answer(#"{"items": []}"#)
      case "equipment-types/oven": return answer(FakeData.ovenDetail)
      case "catalog/brands": return answer(#"{"items": [], "total": 0}"#)
      case "1/equipment": return answer(FakeData.equipment)
      case "1/travel-fee-estimate":
        return answer(#"{"travel_fee_cents": 4200, "currency": "EUR"}"#)
      case "1/service-requests" where request.httpMethod == "POST":
        return answer(#"{"id": "created"}"#, status: 201)
      case "created/submit": return answer("{}")
      case "service-requests/created":
        return answer(
          FakeData.detail("created", "Four mixte", status: "SUBMITTED", actions: #""cancel""#))
      case "service-requests/unanswered":
        return answer(
          FakeData.detail(
            "unanswered", "Lave-vaisselle à capot", status: "NO_TECHNICIAN",
            actions: #""relaunch", "cancel", "delete""#))
      case "1/service-requests":
        switch scenario {
        case .newCustomer: return answer(FakeData.list(nil))
        case .quoteReceived, .quoteToSchedule: return answer(FakeData.quotedList)
        default: return answer(FakeData.list(request.url?.query()))
        }
      case "service-requests/quoted": return answer(FakeData.quoted)
      case "quoted/diagnosis": return answer(FakeData.diagnosis)
      case "quoted/quote":
        return answer(
          scenario == .quoteReceived ? FakeData.quoteReceived : FakeData.quoteToSchedule)
      case "quoted/start-code": return answer(#"{"start_code": null}"#)
      case "service-requests/done": return answer(FakeData.done)
      case "done/diagnosis": return answer(FakeData.diagnosis)
      case "done/quote":
        return answer(FakeData.quote("ACCEPTED", history: FakeData.received, actions: ""))
      case "done/start-code": return answer(#"{"start_code": null}"#)
      case "done/intervention": return answer(FakeData.report)
      case "done/final-price":
        return answer(
          """
          {"travel_fee_cents": 4200, "quote_total_cents": 25860, "total_cents": 30060, "currency": "EUR"}
          """)
      case "done/review":
        return answer(
          """
          {"review": null, "deadline": "2026-12-27T16:00:00.000Z", "allowed_actions": ["review"]}
          """)
      case "me/media-capabilities":
        return answer(
          """
          {"video": {"enabled": true, "max_duration_s": 45, "max_bytes": 524288000, "accepted_types": []}}
          """)
      case "on-the-way/messages" where request.httpMethod == "POST":
        return answer(
          FakeData.message("4", mine: true, text: "Parfait, je vous attends."), status: 201)
      case "on-the-way/messages": return answer(FakeData.conversation)
      case "messages/unread-count":
        let isOnTheWay = request.url?.path().contains("on-the-way") == true
        return answer(#"{"unread_count": \#(isOnTheWay ? 1 : 0)}"#)
      case "messages/read": return answer("", status: 204)
      case let path? where path.hasSuffix("/photo") || path.hasSuffix("/download"):
        return answer(#"{"url": "https://images.invalid/photo"}"#)
      case "service-requests/on-the-way": return answer(FakeData.onTheWay)
      case "on-the-way/status-history", "created/status-history", "unanswered/status-history",
        "quoted/status-history", "done/status-history":
        return answer("[]")
      case "on-the-way/start-code": return answer(FakeData.startCode)
      case "auth/logout": return answer("", status: 204)
      case "password-reset/request": return answer("", status: 202)
      default: return answer(#"{"detail": "Introuvable.", "code": "not_found"}"#, status: 404)
      }
    }

    private var mustAcceptTerms: Bool { scenario == .terms && trip.step == .accepted }

    private func answer(_ body: String, status: Int = 200) -> (body: Data, status: Int) {
      (Data(body.utf8), status)
    }
  }

  private enum FakeData {
    static let customer = """
      {"id": "1", "type": "CUSTOMER", "legal_name": "Le Zinc", "trade_name": null,
       "role": "CUSTOMER_OWNER", "permissions": ["request.read", "request.create", "request.cancel",
         "equipment.read", "equipment.manage", "library.manage"]}
      """

    static let legalDocuments = """
      [{"id": "terms", "type": "TERMS", "version": "2", "url": "https://example.com/cgu",
        "published_at": "2026-12-20T09:00:00.000Z"}]
      """
    static let technician = """
      {"id": "1", "type": "TECHNICIAN", "legal_name": "Froid Service", "trade_name": null,
       "role": "TECHNICIAN_OWNER", "permissions": ["technician.manage"],
       "technician_structure": "COMPANY"}
      """

    static let online = """
      {"online": true, "source": "HOURS", "until": "2026-12-24T17:00:00.000Z", "paused_until": null,
       "changed_at": null}
      """

    static func offer(_ status: String) -> String {
      let isPending = status == "PENDING"
      return """
        {"id": "1", "status": "\(status)", \(job),
         "place": {"city": "Paris", "postal_code": "75011", "kind": "RESTAURANT", "name": null,
          "address_line1": null, "address_line2": null, "contact_name": null,
          "contact_phone": null, "access_instructions": null},
         "distance_km": 3.8, "price_increased": false, "offered_at": "2026-12-24T09:25:00.000Z",
         "responded_at": null, "assignment_id": \(isPending ? "null" : #""1""#),
         "allowed_actions": [\(isPending ? #""accept", "decline""# : "")]}
        """
    }

    static func mission(_ step: Trip.Step) -> String {
      let started = step != .accepted
      let isOnSite = step >= .onSite
      let actions =
        switch step {
        case .accepted: #""start_travel", "enter_start_code", "withdraw""#
        case .onTheWay: #""send_position", "enter_start_code", "withdraw""#
        default: ""
        }
      return """
        {"id": "1", "travel_started_at": \(started ? #""2026-12-24T09:30:00.000Z""# : "null"),
         "arrival": {"status": "\(isOnSite ? "CONFIRMED" : "NOT_ON_SITE")",
          "method": \(isOnSite ? #""CODE""# : "null"),
          "last_distance_m": \(step == .onTheWay ? "2400" : "null")},
         "lateness": {"expected_arrival_at": \(started ? #""2026-12-24T09:55:00.000Z""# : "null"),
          "late_since": null, "reply_before": null},
         "scheduled_start": null,
         "service_request": {"status": "ASSIGNED", \(job), "attachments": [],
          "place": {"city": "Paris", "postal_code": "75011", "kind": "RESTAURANT", "name": "Le Zinc",
           "address_line1": "12 rue des Lilas", "address_line2": null,
           "contact_name": "Camille Durand", "contact_phone": "+33600000000",
           "access_instructions": "Entrée côté cour", "has_access_photo": false}},
         "allowed_actions": [\(actions)]}
        """
    }

    /// Commun à la proposition et à la mission
    private static let job = """
      "urgency": "URGENT", "scheduled_for": null,
      "description": "Ne refroidit plus depuis ce matin.",
      "equipment": {"display_name": "Armoire froide positive", "thermal_class": "COLD",
       "brand": {"name": "Liebherr"}, "model": "GKv 6460", "location_in_establishment": "Cuisine"},
      "technician_fee_cents": 3570, "currency": "EUR"
      """

    static func list(_ query: String?) -> String {
      let items =
        switch query {
        case let query? where query.contains("ACTIVE"):
          [
            summary("on-the-way", "Armoire froide positive", status: "ASSIGNED", urgency: "URGENT"),
            summary("searching", "Four mixte", status: "SUBMITTED", urgency: "SCHEDULED"),
            summary(
              "unanswered", "Lave-vaisselle à capot", status: "NO_TECHNICIAN", urgency: "NORMAL",
              actions: #""relaunch""#),
          ]
        case let query? where query.contains("CLOSED"):
          [
            summary(
              "done", "Machine à glaçons", status: "COMPLETED", urgency: "NORMAL",
              closedAt: #""2026-12-20T16:00:00.000Z""#)
          ]
        default: [String]()
        }
      return #"{"items": [\#(items.map { "{\($0)}" }.joined(separator: ","))], "total": 3}"#
    }

    static let conversation = """
      {"open": true, "allowed_actions": ["send_message"], "total": 3, "unread_count": 1,
       "held": [], "withdrawn": [],
       "items": [
        \(message("1", mine: true, text: "Bonjour, l'entrée est côté cour.")),
        \(message("2", mine: true, text: "Voici la plaque de l'appareil.", photo: true)),
        \(message("3", mine: false, text: "Merci, j'arrive dans vingt minutes avec la pièce."))]}
      """

    static func message(_ id: String, mine: Bool, text: String, photo: Bool = false) -> String {
      let media = #"{"mime_type": "image/jpeg", "expired": false, "status": "READY"}"#
      return """
        {"id": "\(id)", "author_side": "\(mine ? "CUSTOMER" : "TECHNICIAN")",
         "author_first_name": "\(mine ? "Camille" : "Sacha")", "mine": \(mine), "body": "\(text)",
         "photo": \(photo ? media : "null"), "created_at": "2026-12-24T08:2\(id):00.000Z",
         "held_until": null}
        """
    }

    /// Image unie, assez pour voir où les photos s'affichent
    static func photo() -> Data {
      UIGraphicsImageRenderer(size: CGSize(width: 400, height: 300)).jpegData(
        withCompressionQuality: 0.8
      ) { context in
        UIColor.systemGray3.setFill()
        context.fill(CGRect(x: 0, y: 0, width: 400, height: 300))
        UIColor.systemGray.setFill()
        context.fill(CGRect(x: 100, y: 75, width: 200, height: 150))
      }
    }

    static let quotedList = """
      {"items": [{\(summary("quoted", "Four mixte", status: "ASSIGNED", urgency: "NORMAL"))}], "total": 1}
      """

    static let quoted = """
      {\(summary("quoted", "Four mixte", status: "ASSIGNED", urgency: "NORMAL")),
       "description": "Ne chauffe plus.",
       "created_by": {"first_name": "Camille", "last_name": "Durand"},
       "travel_fee_cents": 4200, "currency": "EUR", "cancel_reason": null,
       "attachments": [], "price_increase": null,
       "assignment": {"assigned_at": "2026-12-24T08:12:00.000Z",
        "technician": {"first_name": "Sacha", "last_name": "Martin"},
        "travel_started_at": "2026-12-24T08:20:00.000Z", "arrived_at": "2026-12-24T08:50:00.000Z",
        "expected_arrival_at": "2026-12-24T08:55:00.000Z", "late_since": null}}
      """

    static let diagnosis = """
      {"cause_identified": true, "findings": "Résistance de sole hors service.",
       "created_at": "2026-12-24T09:10:00.000Z"}
      """

    static let received =
      #"{"to_status": "SUBMITTED", "reason": null, "occurred_at": "2026-12-24T09:15:00.000Z"}"#

    static let quoteReceived = quote(
      "SUBMITTED", history: received,
      actions: #""accept", "schedule", "refuse""#)

    static let quoteToSchedule = quote(
      "TO_SCHEDULE",
      history: """
        {"to_status": "SUBMITTED", "reason": null, "occurred_at": "2026-12-24T09:15:00.000Z"},
        {"to_status": "TO_SCHEDULE", "reason": null, "occurred_at": "2026-12-24T09:20:00.000Z"}
        """,
      actions: #""choose_slot", "propose_slot", "refuse""#)

    static let sentQuote = quote("SUBMITTED", history: received, actions: "")

    static func quote(_ status: String, history: String, actions: String) -> String {
      """
      {"id": "1", "status": "\(status)",
       "version": {"note": "Pièce garantie deux ans.", "currency": "EUR",
        "lines": [
         {"position": 1, "kind": "PART", "label": "Résistance de sole 3 kW", "quantity": 1,
          "unit_price_cents": 12550, "total_cents": 12550},
         {"position": 2, "kind": "LABOR", "label": "Remplacement", "quantity": 1.5,
          "unit_price_cents": 6000, "total_cents": 9000}],
        "slots": [
         {"id": "1", "starts_at": "2026-12-28T08:00:00.000Z", "ends_at": "2026-12-28T10:00:00.000Z"},
         {"id": "2", "starts_at": "2026-12-29T13:00:00.000Z", "ends_at": "2026-12-29T15:00:00.000Z"}],
        "subtotal_cents": 21550, "vat_cents": 4310, "total_cents": 25860, "travel_fee_cents": 4200,
        "total_with_travel_fee_cents": 30060},
       "decision_deadline": "2026-12-24T09:30:00.000Z",
       "scheduling_deadline": "2026-12-26T09:20:00.000Z", "chosen_slot": null, "customer_slot": null,
       "history": [\(history)], "allowed_actions": [\(actions)]}
      """
    }

    static let onTheWay = """
      {\(summary("on-the-way", "Armoire froide positive", status: "ASSIGNED", urgency: "URGENT")),
       "description": "Ne refroidit plus depuis ce matin.",
       "created_by": {"first_name": "Camille", "last_name": "Durand"},
       "travel_fee_cents": 4200, "currency": "EUR", "cancel_reason": null,
       "attachments": [], "price_increase": null,
       "assignment": {"assigned_at": "2026-12-24T08:12:00.000Z",
        "technician": {"first_name": "Sacha", "last_name": "Martin"},
        "travel_started_at": "2026-12-24T08:20:00.000Z", "arrived_at": null,
        "expected_arrival_at": "2026-12-24T08:55:00.000Z", "late_since": null}}
      """

    /// Demande sans technicien attribué
    static func detail(_ id: String, _ equipment: String, status: String, actions: String) -> String
    {
      """
      {\(summary(id, equipment, status: status, urgency: "NORMAL", actions: actions)),
       "description": "Ne s'allume plus.",
       "created_by": {"first_name": "Camille", "last_name": "Durand"},
       "travel_fee_cents": 4200, "currency": "EUR", "cancel_reason": null,
       "attachments": [], "price_increase": null, "assignment": null}
      """
    }

    static let done = """
      {\(summary("done", "Machine à glaçons", status: "COMPLETED", urgency: "NORMAL", closedAt: #""2026-12-20T16:00:00.000Z""#)),
       "description": "Ne produit plus de glaçons.",
       "created_by": {"first_name": "Camille", "last_name": "Durand"},
       "travel_fee_cents": 4200, "currency": "EUR", "cancel_reason": null,
       "attachments": [], "price_increase": null,
       "assignment": {"assigned_at": "2026-12-20T13:12:00.000Z",
        "technician": {"first_name": "Sacha", "last_name": "Martin"},
        "travel_started_at": "2026-12-20T13:20:00.000Z", "arrived_at": "2026-12-20T13:50:00.000Z",
        "expected_arrival_at": null, "late_since": null}}
      """

    static let report = """
      {"started_at": "2026-12-20T14:30:00.000Z", "completed_at": "2026-12-20T16:00:00.000Z",
       "back_in_service": true, "work_done": "Pompe remplacée, essai de production correct.",
       "remark": "Nettoyer le filtre chaque mois.",
       "replaced_parts": [{"label": "Pompe à eau", "reference": "PE-120", "quantity": 1}],
       "photos": [{"id": "1", "kind": "BEFORE", "mime_type": "image/jpeg", "expired": false},
        {"id": "2", "kind": "AFTER", "mime_type": "image/jpeg", "expired": false}]}
      """

    static let startedIntervention = """
      {"started_at": "2026-12-24T09:30:00.000Z", "completed_at": null, "back_in_service": null,
       "work_done": null, "remark": null,
       "replaced_parts": [{"label": "Résistance de sole 3 kW", "reference": null, "quantity": 1}],
       "photos": [{"id": "1", "kind": "BEFORE", "mime_type": "image/jpeg", "expired": false}],
       "allowed_actions": ["save_report", "add_photo", "remove_photo"]}
      """

    static let pastMissions = """
      {"items": [{"id": "1", "assigned_at": "2026-12-20T13:12:00.000Z",
       "completed_at": "2026-12-20T16:00:00.000Z", "technician_fee_cents": 3570,
       "outcome": "INTERVENTION", "equipment_name": "Machine à glaçons",
       "description": "Ne produit plus de glaçons.",
       "place": {"name": "Le Zinc", "kind": "RESTAURANT", "address_line1": "12 rue des Lilas",
        "address_line2": null, "postal_code": "75011", "city": "Paris"}}], "total": 1}
      """

    static let receivedReview = """
      {"review": {"punctuality_rating": 5, "competence_rating": 4,
       "comment": "Rapide et clair.", "comment_hidden": false, "author_first_name": "Camille",
       "created_at": "2026-12-21T09:00:00.000Z", "report": null,
       "allowed_actions": ["report"]}}
      """

    static let finances = """
      {"month": "2026-12", "currency": "EUR", "total_cents": 34260, "travel_cents": 8400,
       "repair_cents": 25860, "repair_subtotal_cents": 21550, "repair_vat_cents": 4310,
       "net_total_cents": 33000, "net_travel_cents": 7140, "previous_total_cents": 28000,
       "previous_net_total_cents": 27500,
       "breakdown": {"travel_cents": 7140, "parts_cents": 10860, "labor_cents": 15000,
        "other_cents": 0},
       "operations_count": 3, "by_establishment": null, "by_equipment": null}
      """

    static let financeOperations = """
      {"items": [
       {"id": "1", "kind": "REPAIR", "occurred_at": "2026-12-20T15:10:00.000Z",
        "establishment_name": "Le Zinc", "equipment_name": "Machine à glaçons",
        "amount_cents": 25860, "net_cents": 25860},
       {"id": "2", "kind": "TRAVEL", "occurred_at": "2026-12-20T13:40:00.000Z",
        "establishment_name": "Le Zinc", "equipment_name": "Machine à glaçons",
        "amount_cents": 4200, "net_cents": 3570},
       {"id": "3", "kind": "TRAVEL", "occurred_at": "2026-12-11T08:20:00.000Z",
        "establishment_name": "Chez Marius", "equipment_name": "Four mixte",
        "amount_cents": 4200, "net_cents": 3570}], "total": 3}
      """

    static let coverage = """
      {"availability": {"is_available": true, "weekly_hours": [
        {"weekday": 1, "start": "08:00", "end": "12:00"},
        {"weekday": 1, "start": "14:00", "end": "18:00"},
        {"weekday": 2, "start": "08:00", "end": "18:00"}], "time_zone": "Europe/Paris"},
       "upcoming_time_off": [{"id": "1", "starts_at": "2027-01-03T23:00:00.000Z",
        "ends_at": "2027-01-08T23:00:00.000Z", "reason": "Congés"}],
       "skills": {"categories": [{"id": "cold"}],
        "equipment_types": [{"id": "oven"}]},
       "service_area": {"address_line1": "4 rue des Artisans", "address_line2": null,
        "postal_code": "75011", "city": "Paris", "radius_km": 30, "department_codes": ["93"]},
       "allowed_actions": ["update"]}
      """

    static let categories = """
      [{"id": "hot", "name": "Chaud", "children": [
         {"id": "cooking", "name": "Cuisson", "children": []},
         {"id": "washing", "name": "Laverie", "children": []}]},
       {"id": "cold", "name": "Froid", "children": [
         {"id": "storage", "name": "Conservation", "children": []}]}]
      """

    static let equipmentTypes = """
      {"items": [{"id": "oven", "name": "Four mixte", "category_id": "cooking"},
       {"id": "dishwasher", "name": "Lave-vaisselle à capot", "category_id": "washing"},
       {"id": "fridge", "name": "Armoire froide positive", "category_id": "storage"}], "total": 3}
      """

    static let team = """
      {"items": [
       {"technician_profile_id": "1", "first_name": "Camille", "last_name": "Durand",
        "email": "camille@example.com", "role": "OWNER", "verification_status": "ACCEPTED",
        "provisional_account": false, "online": true, "active_missions": 1,
        "allowed_actions": []},
       {"technician_profile_id": "2", "first_name": "Karim", "last_name": "Benali",
        "email": "karim@example.com", "role": "MEMBER", "verification_status": "ACCEPTED",
        "provisional_account": true, "online": false, "active_missions": 0,
        "allowed_actions": ["reset_password", "remove"]}]}
      """

    static let establishments = """
      {"items": [{"id": "1", "name": "Le Zinc", "archived_at": null}]}
      """

    static let equipment = """
      {"items": [
       {"id": "1", "display_name": "Armoire froide positive", "thermal_class": "COLD",
        "brand": null, "custom_brand_name": null, "model": null,
        "location_in_establishment": "Cuisine"},
       {"id": "2", "display_name": "Four mixte", "thermal_class": "HOT", "brand": null,
        "custom_brand_name": null, "model": null, "location_in_establishment": "Cuisine"}]}
      """

    static let equipmentRecord = """
      {"id": "1", "display_name": "Armoire froide positive", "name": null,
       "establishment": {"id": "1", "name": "Le Zinc"}, "library": {"id": "1", "name": "Cuisine"},
       "thermal_class": "COLD", "equipment_type": {"id": "fridge", "name": "Armoire froide positive"},
       "custom_type_name": null, "brand": {"id": "1", "name": "Liebherr"}, "custom_brand_name": null,
       "model": "GKv 6410", "serial_number": "81.442.107", "location_in_establishment": "À gauche du passe",
       "purchase_date": "2023-04-01", "purchase_date_precision": "MONTH", "warranty_status": "YES",
       "warranty_end_date": "2027-04-01", "power_kw": 0.35, "description": null, "attributes": {},
       "archived_at": null, "version": 1,
       "allowed_actions": ["update", "move", "archive", "add_document"]}
      """

    static let equipmentDocuments = """
      [{"id": "1", "kind": "PHOTO", "title": null, "original_name": "armoire.jpg",
        "mime_type": "image/jpeg"},
       {"id": "2", "kind": "WARRANTY", "title": "Garantie constructeur", "original_name": "garantie.pdf",
        "mime_type": "application/pdf"}]
      """

    static let equipmentHistory = """
      {"items": [
       {"id": "1", "source": "VERIFIED", "kind": "REPAIR", "occurred_on": "2026-11-03",
        "occurred_on_precision": "DAY", "description": "Ventilateur du condenseur changé",
        "replaced_parts": "Ventilateur", "withdrawn_at": null, "withdrawal_reason": null,
        "allowed_actions": []},
       {"id": "2", "source": "DECLARED", "kind": "MAINTENANCE", "occurred_on": "2025-06-01",
        "occurred_on_precision": "MONTH", "description": "Nettoyage du condenseur",
        "replaced_parts": null, "withdrawn_at": null, "withdrawal_reason": null,
        "allowed_actions": ["withdraw"]},
       {"id": "3", "source": "DECLARED", "kind": "BREAKDOWN", "occurred_on": "2024-01-01",
        "occurred_on_precision": "YEAR", "description": "Porte qui ferme mal",
        "replaced_parts": null, "withdrawn_at": "2025-07-01T09:00:00.000Z",
        "withdrawal_reason": "Autre appareil", "allowed_actions": []}], "total": 3}
      """

    static let teamOffers = """
      {"items": [{
       "offer": {"service_request_id": "1", \(offer("PENDING").dropFirst()),
       "recipients": [
        {"offer_id": "1", "technician_profile_id": "1", "first_name": "Camille",
         "last_name": "Durand", "online": true, "distance_km": 3.8, "technician_fee_cents": 3570},
        {"offer_id": "2", "technician_profile_id": "2", "first_name": "Karim",
         "last_name": "Benali", "online": false, "distance_km": 6.1,
         "technician_fee_cents": 3570}]}]}
      """

    static let proofTypes = """
      [{"code": "KBIS", "label": "Extrait Kbis", "description": "De moins de trois mois.",
        "is_required": true, "requires_expiry": false, "is_active": true, "position": 1},
       {"code": "INSURANCE", "label": "Assurance professionnelle", "description": null,
        "is_required": true, "requires_expiry": true, "is_active": true, "position": 2},
       {"code": "FLUIDS", "label": "Attestation fluides frigorigènes", "description": null,
        "is_required": false, "requires_expiry": true, "is_active": true, "position": 3}]
      """

    static let dossier = """
      {"organization": {"legal_name": "Froid Service", "trade_name": null, "siret": "73282932000074",
        "address_line1": "4 rue des Artisans", "address_line2": null, "postal_code": "75011",
        "city": "Paris"},
       "verification_status": "ACCEPTED", "submitted_at": "2026-02-02T09:00:00.000Z",
       "decision_reason": null, "missing_requirements": [],
       "documents": [
        {"id": "1", "document_type": "KBIS", "original_name": "kbis.pdf",
         "mime_type": "application/pdf", "expires_on": null, "is_expired": false,
         "expires_soon": false, "status": "ACCEPTED", "rejection_reason": null,
         "archived_at": null, "allowed_actions": ["download"]},
        {"id": "2", "document_type": "INSURANCE", "original_name": "assurance-2026.pdf",
         "mime_type": "application/pdf", "expires_on": "2027-01-06", "is_expired": false,
         "expires_soon": true, "status": "ACCEPTED", "rejection_reason": null,
         "archived_at": null, "allowed_actions": ["download"]}],
       "compliance": {"status": "EXPIRING_SOON", "deadline": "2027-01-06"},
       "allowed_actions": ["upload_document"], "team_member": false}
      """

    static let receivedReviews = """
      {"items": [
       {"id": "1", "assignment_id": "1", "punctuality_rating": 5, "competence_rating": 4,
        "comment": "Rapide et clair.", "comment_hidden": false, "author_first_name": "Camille",
        "created_at": "2026-12-21T09:00:00.000Z", "report": null, "allowed_actions": ["report"]},
       {"id": "2", "assignment_id": "2", "punctuality_rating": 4, "competence_rating": 5,
        "comment": null, "comment_hidden": false, "author_first_name": null,
        "created_at": "2026-12-11T17:00:00.000Z", "report": null, "allowed_actions": ["report"]}],
       "total": 2, "punctuality_average": 4.5, "competence_average": 4.5}
      """

    static let ovenDetail = """
      {"attributes": [
        {"code": "energy", "label": "Énergie", "value_type": "ENUM", "unit": null,
         "allowed_values": ["Électrique", "Gaz"], "is_required": false},
        {"code": "levels", "label": "Niveaux", "value_type": "NUMBER", "unit": null,
         "allowed_values": null, "is_required": true}]}
      """

    static let startCode = """
      {"start_code": {"code": "4821", "locked": false, "purpose": "ARRIVAL", "presence_minutes": 10,
       "allowed_actions": ["renew"]}}
      """

    private static func summary(
      _ id: String, _ equipment: String, status: String, urgency: String, actions: String = "",
      closedAt: String = "null"
    ) -> String {
      """
      "id": "\(id)", "establishment": {"id": "1", "name": "Le Zinc"},
      "equipment": {"id": "1", "display_name": "\(equipment)"}, "status": "\(status)", "urgency": "\(urgency)",
      "scheduled_for": "2027-01-04T08:30:00.000Z", "created_at": "2026-12-24T08:00:00.000Z",
      "submitted_at": "2026-12-24T08:05:00.000Z", "closed_at": \(closedAt),
      "allowed_actions": [\(actions)]
      """
    }
  }

  /// Avancement de la mission simulée : une relecture ne revient pas en arrière.
  private final class Trip: Sendable {
    enum Step: Int, Comparable {
      case accepted, onTheWay, onSite, reported, quoted, agreed, started, closed

      static func < (left: Self, right: Self) -> Bool { left.rawValue < right.rawValue }
    }

    private let current: Mutex<Step>

    init(step: Step) { current = Mutex(step) }

    var step: Step { current.withLock { $0 } }
    func move(to step: Step) { current.withLock { $0 = step } }
  }

  /// Position simulée : pas de question du système pendant un parcours.
  final class FakeLocator: Locator {
    private let position = Position(latitude: 48.86, longitude: 2.38, accuracy: 10)

    func current() async -> Position? { position }
    func updates() -> AsyncStream<LocatorUpdate> {
      AsyncStream { $0.yield(.position(position)) }
    }
  }

  private final class MemoryTokenStore: RefreshTokenStore {
    private let token: Mutex<String?>

    init(isSignedIn: Bool) { token = Mutex(isSignedIn ? "renouvellement" : nil) }

    func read() -> String? { token.withLock { $0 } }
    func save(_ token: String) { self.token.withLock { $0 = token } }
    func delete() { token.withLock { $0 = nil } }
  }
#endif
