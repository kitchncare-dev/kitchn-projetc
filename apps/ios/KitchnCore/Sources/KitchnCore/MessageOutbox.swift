import Foundation
import Observation

/// Message en cours de saisie.
public struct MessageDraft: Equatable, Sendable {
  public var text = ""
  public var attachment: Attachment?
  /// Vidéo raccourcie : ce qui en sera envoyé
  public var notice: String?

  public init(text: String = "", attachment: Attachment? = nil, notice: String? = nil) {
    self.text = text
    self.attachment = attachment
    self.notice = notice
  }
}

/// Message parti d'ici, pas encore confirmé par l'API.
struct OutgoingMessage: Equatable, Sendable {
  /// Sert aussi de clé : un nouvel essai n'envoie pas deux fois
  var id = UUID().uuidString
  let text: String
  let attachment: Attachment?
  /// Part de la vidéo déjà déposée, de 0 à 1
  var progress: Double?
  /// Vidéo déposée dont le message n'a pas pu être créé : un nouvel essai ne la renvoie pas
  var depositedID: String?
  /// Raison de l'échec ; absente pendant l'envoi
  var error: String?
}

struct MessageThread: Equatable, Sendable {
  var draft = MessageDraft()
  var outgoing: [OutgoingMessage] = []
}

/// Brouillons et envois de toutes les conversations. Ils vivent aussi longtemps que la session, et non que l'écran :
/// quitter une conversation n'interrompt pas un envoi et ne perd pas une saisie.
@MainActor
@Observable
public final class MessageOutbox {
  enum Event {
    case sent(Message)
    /// Conversation fermée entre-temps, ou messages retenus refusés avec celui-ci : à relire
    case refused
  }

  private var threads: [String: MessageThread] = [:]
  @ObservationIgnored private var store: MessageStore?
  @ObservationIgnored private var userID: String?
  /// Conversation à l'écran
  @ObservationIgnored private var listener:
    (requestID: String, receive: @MainActor (Event) async -> Void)?
  @ObservationIgnored var onSessionEnded: @MainActor () -> Void = {}
  /// Un envoi commence, ou plus aucun n'est en cours : de quoi demander du temps au système.
  @ObservationIgnored public var onSendingChange: @MainActor (Bool) -> Void = { _ in }
  @ObservationIgnored private var isSending = false
  private let api: APIClient
  private let storage: URL?

  init(api: APIClient, storage: URL?) {
    self.api = api
    self.storage = storage
  }

  /// À la connexion : retrouve ce que cette personne avait laissé.
  func open(userID: String) {
    guard userID != self.userID else { return }
    self.userID = userID
    store = storage.map { MessageStore(root: $0, userID: userID) }
    threads = store?.load() ?? [:]
    reportSending()
  }

  /// À la déconnexion : rien ne reste sur le téléphone.
  func clear() {
    store?.erase()
    store = nil
    userID = nil
    threads = [:]
    reportSending()
  }

  func listen(to requestID: String, _ receive: @escaping @MainActor (Event) async -> Void) {
    listener = (requestID, receive)
  }

  // MARK: Lecture

  func draft(_ requestID: String) -> MessageDraft { threads[requestID]?.draft ?? MessageDraft() }
  func outgoing(_ requestID: String) -> [OutgoingMessage] { threads[requestID]?.outgoing ?? [] }

  /// Ce qui attend dans la conversation d'une demande, à dire sans l'ouvrir.
  public func notice(for requestID: String) -> String? {
    let outgoing = outgoing(requestID)
    let failures = outgoing.count { $0.error != nil }
    if failures > 0 {
      return failures == 1 ? "1 message non envoyé" : "\(failures) messages non envoyés"
    }
    if !outgoing.isEmpty { return "Envoi en cours…" }
    return draft(requestID) == MessageDraft() ? nil : "Brouillon"
  }

  // MARK: Saisie et envoi

  func set(draft: MessageDraft, for requestID: String) {
    change(requestID) { $0.draft = draft }
  }

  /// Le brouillon devient un message en cours d'envoi.
  func sendDraft(_ requestID: String) async {
    let draft = draft(requestID)
    let text = draft.text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty || draft.attachment != nil else { return }
    let message = OutgoingMessage(text: text, attachment: draft.attachment)
    change(requestID) {
      $0.draft = MessageDraft()
      $0.outgoing.append(message)
    }
    await deliver(message, requestID)
  }

  func retry(_ id: String, _ requestID: String) async {
    guard outgoing(requestID).contains(where: { $0.id == id && $0.error != nil }) else { return }
    update(id, requestID) {
      $0.error = nil
      $0.progress = nil
    }
    guard let message = outgoing(requestID).first(where: { $0.id == id }) else { return }
    await deliver(message, requestID)
  }

  func discard(_ id: String, _ requestID: String) {
    change(requestID) { $0.outgoing.removeAll { $0.id == id && $0.error != nil } }
  }

  private func deliver(_ message: OutgoingMessage, _ requestID: String) async {
    do throws(APIError) {
      let sent = try await transmit(message, requestID)
      change(requestID) { $0.outgoing.removeAll { $0.id == message.id } }
      await tell(requestID, .sent(sent))
    } catch {
      // Déconnexion pendant l'envoi : ce message n'est plus à personne
      guard outgoing(requestID).contains(where: { $0.id == message.id }) else { return }
      update(message.id, requestID) { $0.error = error.message }
      if error == .sessionEnded { return onSessionEnded() }
      if case .refused = error { await tell(requestID, .refused) }
    }
  }

  private func tell(_ requestID: String, _ event: Event) async {
    if let listener, listener.requestID == requestID { await listener.receive(event) }
  }

  private func transmit(
    _ message: OutgoingMessage, _ requestID: String
  ) async throws(APIError) -> Message {
    guard case .video(let video) = message.attachment else {
      return try await api.send(message: message, requestID: requestID)
    }
    let id = message.id
    let videoID: String
    if let deposited = message.depositedID {
      videoID = deposited
    } else {
      update(id, requestID) { $0.progress = 0 }
      videoID = try await api.deposit(video, path: APIClient.messages(requestID)) { progress in
        Task { @MainActor [weak self] in self?.advance(id, requestID, to: progress) }
      }
      update(id, requestID) { $0.depositedID = videoID }
    }
    do throws(APIError) {
      return try await api.complete(
        videoID: videoID, text: message.text, requestID: requestID, key: id)
    } catch {
      // Refus définitif : le prochain essai redépose la vidéo. Panne passagère : elle est gardée.
      if error.isFinal { update(id, requestID) { $0.depositedID = nil } }
      throw error
    }
  }

  /// De pour cent en pour cent : l'écran n'est pas redessiné à chaque paquet, et un retardataire ne fait pas reculer.
  private func advance(_ id: String, _ requestID: String, to progress: Double) {
    update(id, requestID) {
      if progress >= ($0.progress ?? 0) + 0.01 { $0.progress = progress }
    }
  }

  private func update(
    _ id: String, _ requestID: String, _ change: (inout OutgoingMessage) -> Void
  ) {
    guard let index = outgoing(requestID).firstIndex(where: { $0.id == id }) else { return }
    self.change(requestID) { change(&$0.outgoing[index]) }
  }

  private func change(_ requestID: String, _ change: (inout MessageThread) -> Void) {
    let before = threads[requestID] ?? MessageThread()
    var after = before
    change(&after)
    guard after != before else { return }
    threads[requestID] = after == MessageThread() ? nil : after
    // La progression et les échecs ne se gardent pas : inutile d'écrire à chaque paquet
    if Self.kept(after) != Self.kept(before) { store?.save(after, requestID: requestID) }
    reportSending()
  }

  private static func kept(_ thread: MessageThread) -> MessageThread {
    var kept = thread
    for index in kept.outgoing.indices {
      kept.outgoing[index].progress = nil
      kept.outgoing[index].error = nil
    }
    return kept
  }

  private func reportSending() {
    let now = threads.values.contains { $0.outgoing.contains { $0.error == nil } }
    guard now != isSending else { return }
    isSending = now
    onSendingChange(now)
  }
}
