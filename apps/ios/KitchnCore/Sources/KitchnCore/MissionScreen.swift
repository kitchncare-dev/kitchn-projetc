import Foundation
import Observation

/// Une mission, du départ à l'arrivée. Chaque action prévient le client : elle se confirme en ligne.
@MainActor
@Observable
public final class MissionScreen {
  public enum State: Equatable, Sendable {
    case loading
    /// `warning` : dernière lecture échouée, l'écran n'est peut-être plus à jour
    case loaded(Mission, warning: String?)
    /// Terminée, retirée par le client ou confiée à un autre technicien
    case ended
    case failed(message: String)
  }

  public enum Action: Equatable, Sendable {
    case startTravel, confirmOnTheWay, confirmArrival, withdraw
    /// Créneau proposé par le client
    case acceptSlot
    /// Réparation acceptée ou planifiée
    case startIntervention
    /// Clôture avec le seul rapport
    case close
  }

  /// Une fois sur place : rapport et devis envoyés, intervention démarrée
  public struct Work: Equatable, Sendable {
    public let diagnosis: Diagnosis?
    public let quote: Quote?
    public fileprivate(set) var intervention: InterventionReport?

    public var canStart: Bool { intervention == nil && quote?.isAgreed == true }
    /// Le devis est facultatif : sans lui, ou s'il a expiré, le rapport suffit
    public var canClose: Bool {
      diagnosis != nil && intervention == nil && (quote == nil || quote?.status == .expired)
    }
  }

  public private(set) var state = State.loading
  /// `nil` avant l'arrivée, ou tant que rien n'a pu être lu
  public private(set) var work: Work?
  /// Rapport ou devis illisible à la dernière lecture
  public private(set) var isWorkUnavailable = false
  /// Action en cours d'envoi
  public private(set) var running: Action?
  public private(set) var error: String?
  /// `nil` s'il n'a pas pu être lu
  public private(set) var unreadMessages: Int?
  /// Désistement enregistré : l'écran se ferme
  public private(set) var isWithdrawn = false
  /// Code du client : quatre chiffres, sans rien d'autre
  public var code = "" {
    didSet {
      let digits = String(code.filter { $0.isASCII && $0.isNumber }.prefix(4))
      if digits != code { code = digits }
    }
  }

  private let session: AppSession
  private let tracker: TravelTracker
  public let missionID: String
  public let photos: InterventionPhotos
  /// La même d'un essai à l'autre : la mission n'est jamais clôturée deux fois
  private let closingKey = UUID().uuidString
  /// Change avec chaque réponse à une action : une lecture commencée avant est alors périmée
  private var workRevision = 0

  public init(session: AppSession, tracker: TravelTracker, missionID: String) {
    self.session = session
    self.tracker = tracker
    self.missionID = missionID
    photos = InterventionPhotos(session: session, missionID: missionID)
    photos.onChange = { [weak self] in self?.show($0) }
  }

  public var conversation: ConversationID { .assignment(missionID) }

  /// Tant que l'écran est affiché : le client peut écrire ou annuler, et l'API demander une confirmation.
  public func follow(every interval: Duration = .seconds(15)) async {
    while !Task.isCancelled, state != .ended, !isWithdrawn {
      await refresh()
      try? await Task.sleep(for: interval)
    }
  }

  public func refresh() async {
    guard running == nil else { return }
    if case .failed = state { state = .loading }
    async let unread = session.api.unreadMessages(conversation)
    do throws(APIError) {
      let mission = try await session.api.mission(id: missionID)
      // Une action a abouti pendant la lecture : sa réponse est plus récente
      if running == nil { show(mission) }
    } catch {
      guard !Task.isCancelled, running == nil else { return }
      switch (error, state) {
      case (.sessionEnded, _): return session.end()
      case (.refused(404, _, _), _):
        end()
      case (_, .loaded(let mission, _)): state = .loaded(mission, warning: error.message)
      default: state = .failed(message: error.message)
      }
    }
    unreadMessages = await unread
    await refreshWork()
  }

  /// Une position envoyée pendant le trajet fait avancer la mission.
  public func receive(_ mission: Mission) async {
    guard mission.id == missionID, running == nil else { return }
    show(mission)
    if mission.step() == .onSite { await refreshWork() }
  }

  private func refreshWork() async {
    guard case .loaded(let mission, _) = state, mission.step() == .onSite else { return }
    async let diagnosis = session.api.diagnosis(missionID: missionID)
    async let quote = session.api.quote(missionID: missionID)
    async let intervention = session.api.intervention(missionID: missionID)
    let revision = workRevision
    do {
      let read = Work(
        diagnosis: try await diagnosis, quote: try await quote,
        intervention: try await intervention)
      guard revision == workRevision else { return }
      work = read
      isWorkUnavailable = false
    } catch {
      if !Task.isCancelled { isWorkUnavailable = true }
    }
  }

  public func perform(_ action: Action) async {
    guard running == nil else { return }
    error = nil
    if action == .confirmArrival, code.count != 4 {
      error = "Le code du client a quatre chiffres."
      return
    }
    // Réparation planifiée : le code, sauf si la présence est confirmée
    let isScheduled = work?.quote?.status == .scheduled
    if action == .startIntervention, isScheduled, code.count != 4,
      !code.isEmpty || !isPresenceConfirmed
    {
      error = "Saisissez les quatre chiffres du code du client."
      return
    }
    running = action
    do throws(APIError) {
      switch action {
      case .startTravel:
        let position = await tracker.currentPosition()
        show(try await session.api.startTravel(missionID: missionID, from: position))
      case .confirmOnTheWay:
        let position = await tracker.currentPosition()
        show(try await session.api.confirmOnTheWay(missionID: missionID, from: position))
      case .confirmArrival:
        show(try await session.api.confirmArrival(missionID: missionID, code: code))
        code = ""
      case .withdraw:
        try await session.api.withdraw(missionID: missionID)
        isWithdrawn = true
        tracker.stop(missionID)
      case .acceptSlot:
        guard let slot = work?.quote?.customerSlot else { break }
        try await session.api.accept(slot: slot, missionID: missionID)
      case .startIntervention:
        show(
          try await session.api.startIntervention(
            missionID: missionID, code: isScheduled && !code.isEmpty ? code : nil))
        code = ""
        tracker.stop(missionID)
      case .close:
        try await session.api.close(missionID: missionID, key: closingKey)
        end()
      }
      running = nil
      if action == .acceptSlot || action == .confirmArrival { await refreshWork() }
    } catch {
      running = nil
      if error == .sessionEnded { return session.end() }
      self.error = error.message
      // La mission a pu changer entre-temps : annulée, ou déjà confirmée
      switch error {
      case .refused(404, _, _), .refused(409, _, _): await refresh()
      default: break
      }
    }
  }

  private var isPresenceConfirmed: Bool {
    if case .loaded(let mission, _) = state { mission.isPresenceConfirmed } else { false }
  }

  /// Intervention terminée ou mission clôturée : elle passe dans l'historique.
  public func end() {
    state = .ended
    tracker.stop(missionID)
  }

  private func show(_ report: InterventionReport) {
    workRevision += 1
    work?.intervention = report
  }

  private func show(_ mission: Mission) {
    state = .loaded(mission, warning: nil)
    tracker.update(mission)
  }
}
