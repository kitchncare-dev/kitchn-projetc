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

  /// Photos et vidéos par demande, celles déjà jointes au brouillon comprises
  private static let maximumMedia = 10
  private static let maximumVideos = 3

  public private(set) var state = State.loading
  public private(set) var establishments: [Establishment] = []
  public private(set) var equipment: [Equipment] = []
  public private(set) var isLoadingEquipment = false
  /// Frais de déplacement estimés ; absents tant qu'ils ne sont pas lus, ou s'ils ne peuvent pas l'être
  public private(set) var travelFee: String?
  public private(set) var photos: [UploadedFile] = []
  public private(set) var videos: [DraftVideo] = []
  /// `nil` : pas de vidéo possible, ou pas encore su
  public private(set) var videoLimits: VideoLimits?
  /// Photos et vidéos déjà enregistrées avec le brouillon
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
  private var attachedVideos = 0
  /// Vidéo en cours d'envoi, et sa part déjà envoyée
  private var upload: (id: UUID, percent: Int)?
  private let draftKey = UUID().uuidString
  private let submitKey = UUID().uuidString

  public init(
    session: AppSession, organizationID: String, draftID: String? = nil,
    equipment: EquipmentRecord? = nil, now: Date = .now
  ) {
    self.session = session
    self.organizationID = organizationID
    requestID = draftID
    // Demande ouverte depuis la fiche d'un équipement
    establishmentID = equipment?.establishmentID
    equipmentID = equipment?.id
    let earliest = now.addingTimeInterval(24 * 3600)
    scheduleRange = earliest...now.addingTimeInterval(30 * 24 * 3600)
    scheduledFor = Date.atNine(daysFromNow: 2, now: now) ?? earliest
  }

  public var isDraft: Bool { requestID != nil }
  public var isSending: Bool { progress != nil }
  public var remainingMedia: Int {
    Self.maximumMedia - attachedCount - photos.count - videos.count
  }
  public var acceptsVideo: Bool {
    videoLimits != nil && attachedVideos + videos.count < Self.maximumVideos
  }
  /// Un brouillon ne change pas d'établissement.
  public var canChooseEstablishment: Bool { establishments.count > 1 && !isDraft }
  public var selectedEquipment: Equipment? { equipment.first { $0.id == equipmentID } }

  /// Fermer ferait perdre une saisie.
  public var hasInput: Bool { !trimmedDescription.isEmpty || !photos.isEmpty || !videos.isEmpty }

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
      if let limits = try? await session.api.videoLimits(), limits.isEnabled {
        videoLimits = limits
      }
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

  /// Équipement ajouté depuis ce formulaire : il est relu avec les autres, puis choisi.
  public func didAdd(equipmentID id: String) async {
    guard let establishment = establishmentID else { return }
    error = nil
    do throws(APIError) {
      let items = try await session.api.equipment(
        organizationID: organizationID, establishmentID: establishment)
      guard establishmentID == establishment else { return }
      equipment = items
      if items.contains(where: { $0.id == id }) { equipmentID = id }
    } catch {
      show(error)
    }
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
    attachedVideos = draft.details.attachments.count { $0.file.isVideo }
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

  public func add(_ attachment: Attachment, notice: String? = nil) {
    guard remainingMedia > 0 else { return }
    switch attachment {
    case .photo(let photo): photos.append(photo)
    case .video(let video):
      guard acceptsVideo else { return report("\(Self.maximumVideos) vidéos au plus par demande.") }
      videos.append(DraftVideo(video: video, notice: notice))
    }
  }

  public func remove(_ photo: UploadedFile) { photos.removeAll { $0.id == photo.id } }

  public func remove(_ video: DraftVideo) { videos.removeAll { $0.id == video.id } }

  /// Photo ou vidéo refusée avant l'envoi.
  public func report(_ refusal: String) { error = refusal }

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

  /// Enregistre le brouillon, ses photos et ses vidéos puis, si `submitting`, l'envoie aux techniciens. Après un échec, un nouvel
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
      while let video = videos.first {
        try await attach(video, requestID: id)
        videos.removeFirst()
        attachedCount += 1
        attachedVideos += 1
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

  private func attach(_ draft: DraftVideo, requestID: String) async throws(APIError) {
    progress = "Envoi de la vidéo"
    let videoID: String
    if let deposited = draft.depositedID {
      videoID = deposited
    } else {
      upload = (draft.id, 0)
      defer { upload = nil }
      videoID = try await session.api.deposit(
        draft.video, path: "v1/service-requests/\(requestID)"
      ) { part in
        Task { @MainActor [weak self] in self?.advance(draft.id, to: part) }
      }
      videos[0].depositedID = videoID
    }
    do throws(APIError) {
      try await session.api.attach(
        videoID: videoID, requestID: requestID, key: draft.id.uuidString)
    } catch {
      if error.isFinal { videos[0].depositedID = nil }
      throw error
    }
  }

  /// Un retardataire ne fait pas reculer, et n'écrit rien une fois la vidéo partie.
  private func advance(_ id: UUID, to part: Double) {
    let percent = Int(part * 100)
    guard let upload, upload.id == id, percent > upload.percent else { return }
    self.upload = (id, percent)
    progress = "Envoi de la vidéo : \(percent) %"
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
}
