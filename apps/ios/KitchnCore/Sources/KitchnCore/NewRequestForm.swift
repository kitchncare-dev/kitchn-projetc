import Foundation
import Observation

/// Nouvelle demande d'intervention, ou reprise d'un brouillon. L'API vérifie tout : droits, équipement, date, zone.
@MainActor
@Observable
public final class NewRequestForm {
  public enum State: Equatable, Sendable {
    case loading
    case ready
    /// Aucun établissement accessible à la personne
    case noEstablishment
    case failed(message: String)
  }

  public enum Urgency: String, CaseIterable, Sendable {
    case urgent = "URGENT"
    case normal = "NORMAL"
    case scheduled = "SCHEDULED"

    public var label: String {
      switch self {
      case .urgent: "Urgente"
      case .normal: "Normale"
      case .scheduled: "Planifiée"
      }
    }

    public var hint: String {
      switch self {
      case .urgent: "Le service est bloqué : un technicien au plus vite."
      case .normal: "La panne gêne mais le service continue."
      case .scheduled: "Passage à la date et à l'heure de votre choix."
      }
    }
  }

  public enum Outcome: Equatable, Sendable {
    /// Partie aux techniciens
    case sent(requestID: String)
    case keptAsDraft
  }

  /// Photos par demande, celles déjà jointes au brouillon comprises
  private static let maximumPhotos = 10

  public private(set) var state = State.loading
  public private(set) var establishments: [Establishment] = []
  public private(set) var equipment: [Equipment] = []
  public private(set) var isLoadingEquipment = false
  /// Frais de déplacement estimés ; absents tant qu'ils ne sont pas lus, ou s'ils ne peuvent pas l'être
  public private(set) var travelFee: String?
  public private(set) var photos: [UploadedFile] = []
  /// Photos déjà enregistrées avec le brouillon
  public private(set) var attachedCount = 0
  /// Étape en cours pendant l'envoi
  public private(set) var progress: String?
  public private(set) var error: String?

  public private(set) var establishmentID: String?
  public var equipmentID: String?
  public var description = ""
  public var urgency = Urgency.normal
  public var scheduledFor: Date
  /// De 24 heures à 30 jours à l'avance (règle R04)
  public let scheduleRange: ClosedRange<Date>

  private let session: AppSession
  private let organizationID: String
  /// Brouillon côté API : repris, ou créé par un premier essai. Il est alors modifié, jamais recréé.
  private var requestID: String?
  private let draftKey = UUID().uuidString
  private let submitKey = UUID().uuidString

  public init(
    session: AppSession, organizationID: String, draftID: String? = nil, now: Date = .now
  ) {
    self.session = session
    self.organizationID = organizationID
    requestID = draftID
    let earliest = now.addingTimeInterval(24 * 3600)
    scheduleRange = earliest...now.addingTimeInterval(30 * 24 * 3600)
    scheduledFor = Self.inTwoDays(from: now) ?? earliest
  }

  public var isDraft: Bool { requestID != nil }
  public var isSending: Bool { progress != nil }
  public var remainingPhotos: Int { Self.maximumPhotos - attachedCount - photos.count }
  /// Un brouillon ne change pas d'établissement.
  public var canChooseEstablishment: Bool { establishments.count > 1 && !isDraft }
  public var selectedEquipment: Equipment? { equipment.first { $0.id == equipmentID } }

  /// Fermer ferait perdre une saisie.
  public var hasInput: Bool { !trimmedDescription.isEmpty || !photos.isEmpty }

  /// Pannes fréquentes : un appui les ajoute à la description.
  public var symptoms: [String] {
    switch selectedEquipment?.thermalClass {
    case "HOT":
      [
        "Ne chauffe plus", "Ne s'allume plus", "Disjoncte", "Fuite d'eau", "Bruit anormal",
        "Message d'erreur",
      ]
    case "COLD":
      [
        "Ne refroidit plus", "Température trop haute", "Givre ou glace", "Fuite d'eau",
        "Bruit anormal", "Message d'erreur",
      ]
    default: ["Ne s'allume plus", "Fuite d'eau", "Bruit anormal", "Message d'erreur"]
    }
  }

  // MARK: Lecture

  public func load() async {
    state = .loading
    do throws(APIError) {
      if let requestID { try await resume(requestID) }
      establishments = try await session.api.establishments(organizationID: organizationID)
      guard let establishment = establishmentID ?? establishments.first?.id else {
        state = .noEstablishment
        return
      }
      establishmentID = establishment
      equipment = try await session.api.equipment(
        organizationID: organizationID, establishmentID: establishment)
      preselect()
      state = .ready
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      state = .failed(message: error.message)
    }
  }

  public func choose(establishment id: String) async {
    guard id != establishmentID else { return }
    establishmentID = id
    equipmentID = nil
    equipment = []
    error = nil
    isLoadingEquipment = true
    do throws(APIError) {
      let items = try await session.api.equipment(
        organizationID: organizationID, establishmentID: id)
      // Un autre établissement a pu être choisi pendant la lecture
      guard establishmentID == id else { return }
      equipment = items
      preselect()
    } catch {
      guard establishmentID == id else { return }
      show(error)
    }
    isLoadingEquipment = false
  }

  /// À relire quand l'établissement ou l'urgence change : le prix affiché est celui de la demande.
  public func refreshFee() async {
    guard let establishmentID else { return }
    let urgency = urgency
    travelFee = nil
    let fee = try? await session.api.travelFee(
      establishmentID: establishmentID, urgency: urgency.rawValue)
    if self.establishmentID == establishmentID, self.urgency == urgency { travelFee = fee }
  }

  private func resume(_ id: String) async throws(APIError) {
    let draft = try await session.api.tracking(requestID: id)
    guard draft.request.allows(.submit) else {
      throw .refused(
        status: 409, code: "request_not_editable", message: "Cette demande n'est plus un brouillon."
      )
    }
    establishmentID = draft.request.establishment.id
    equipmentID = draft.request.equipment.id
    description = draft.details.description
    urgency = Urgency(rawValue: draft.request.urgency) ?? .normal
    // Une date devenue trop proche est ramenée au premier moment possible
    if let date = draft.request.scheduledFor {
      scheduledFor = min(max(date, scheduleRange.lowerBound), scheduleRange.upperBound)
    }
    attachedCount = draft.details.attachments.count
  }

  /// Un seul équipement : c'est lui.
  private func preselect() {
    if equipmentID == nil, equipment.count == 1 { equipmentID = equipment[0].id }
  }

  // MARK: Saisie

  public func add(symptom: String) {
    let text = trimmedDescription
    let end = text.isEmpty || [".", "!", "?"].contains(text.last) ? "" : "."
    description = text.isEmpty ? "\(symptom). " : "\(text)\(end) \(symptom). "
  }

  public func add(photo jpeg: Data) {
    guard remainingPhotos > 0 else { return }
    photos.append(UploadedFile(jpeg: jpeg))
  }

  public func remove(_ photo: UploadedFile) { photos.removeAll { $0.id == photo.id } }

  public func reportUnreadablePhoto() {
    error = "Une photo est illisible : choisissez-la de nouveau, ou prenez-en une autre."
  }

  /// Avant de demander confirmation : dit ce qui manque.
  public func isComplete() -> Bool {
    if equipmentID == nil {
      error = "Choisissez l'équipement en panne."
    } else if trimmedDescription.isEmpty {
      error = "Décrivez la panne en quelques mots."
    } else {
      error = nil
    }
    return error == nil
  }

  // MARK: Envoi

  /// Enregistre le brouillon et ses photos puis, si `submitting`, l'envoie aux techniciens. Après un échec, un nouvel
  /// essai reprend où le précédent s'est arrêté : rien n'est créé ni envoyé deux fois.
  public func save(submitting: Bool) async -> Outcome? {
    guard !isSending, isComplete(), let establishmentID, let equipmentID else { return nil }
    progress = "Enregistrement de la demande"
    defer { progress = nil }
    do throws(APIError) {
      let draft = DraftBody(
        equipmentID: equipmentID, urgency: urgency.rawValue,
        scheduledFor: urgency == .scheduled ? scheduledFor : nil, description: trimmedDescription)
      let id = try await session.api.saveDraft(
        draft, id: requestID, establishmentID: establishmentID, key: draftKey)
      requestID = id
      while let photo = photos.first {
        progress =
          photos.count > 1 ? "Envoi des photos : encore \(photos.count)" : "Envoi de la photo"
        try await session.api.addPhoto(photo, requestID: id)
        photos.removeFirst()
        attachedCount += 1
      }
      guard submitting else { return .keptAsDraft }
      progress = "Envoi aux techniciens"
      try await session.api.submit(requestID: id, key: submitKey)
      return .sent(requestID: id)
    } catch {
      show(error)
      return nil
    }
  }

  private var trimmedDescription: String {
    description.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private func show(_ failure: APIError) {
    switch failure {
    case .sessionEnded: session.end()
    // La première réponse s'est perdue, puis la saisie a changé
    case .refused(_, "idempotency_key_reused", _):
      error = "Cette demande est peut-être déjà enregistrée : regardez dans vos brouillons."
    default:
      error =
        isDraft && isSending
        ? "\(failure.message) La demande reste dans vos brouillons." : failure.message
    }
  }

  /// Après-demain à 9 heures, à Paris.
  private static func inTwoDays(from now: Date) -> Date? {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .paris
    return calendar.date(byAdding: .day, value: 2, to: now).flatMap {
      calendar.date(bySettingHour: 9, minute: 0, second: 0, of: $0)
    }
  }
}
