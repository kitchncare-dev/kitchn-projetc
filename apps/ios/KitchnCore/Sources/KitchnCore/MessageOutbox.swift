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

  /// Par `ConversationID.key`
  private var threads: [String: MessageThread] = [:]
  @ObservationIgnored private var store: MessageStore?
  @ObservationIgnored private var userID: String?
  /// Conversation à l'écran
  @ObservationIgnored private var listener:
    (conversation: ConversationID, receive: @MainActor (Event) async -> Void)?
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

  func listen(
    to conversation: ConversationID, _ receive: @escaping @MainActor (Event) async -> Void
  ) {
    listener = (conversation, receive)
  }

  // MARK: Lecture

  func draft(_ conversation: ConversationID) -> MessageDraft {
    threads[conversation.key]?.draft ?? MessageDraft()
  }
  func outgoing(_ conversation: ConversationID) -> [OutgoingMessage] {
    threads[conversation.key]?.outgoing ?? []
  }

  /// Ce qui attend dans la conversation, à dire sans l'ouvrir.
  public func notice(for conversation: ConversationID) -> String? {
    let outgoing = outgoing(conversation)
    let failures = outgoing.count { $0.error != nil }
    if failures > 0 {
      return failures == 1 ? "1 message non envoyé" : "\(failures) messages non envoyés"
    }
    if !outgoing.isEmpty { return "Envoi en cours…" }
    return draft(conversation) == MessageDraft() ? nil : "Brouillon"
  }

  // MARK: Saisie et envoi

  func set(draft: MessageDraft, for conversation: ConversationID) {
    change(conversation) { $0.draft = draft }
  }

  /// Le brouillon devient un message en cours d'envoi.
  func sendDraft(_ conversation: ConversationID) async {
    let draft = draft(conversation)
    let text = draft.text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty || draft.attachment != nil else { return }
    let message = OutgoingMessage(text: text, attachment: draft.attachment)
    change(conversation) {
      $0.draft = MessageDraft()
      $0.outgoing.append(message)
    }
    await deliver(message, conversation)
  }

  func retry(_ id: String, _ conversation: ConversationID) async {
    guard outgoing(conversation).contains(where: { $0.id == id && $0.error != nil }) else { return }
    update(id, conversation) {
      $0.error = nil
      $0.progress = nil
    }
    guard let message = outgoing(conversation).first(where: { $0.id == id }) else { return }
    await deliver(message, conversation)
  }

  func discard(_ id: String, _ conversation: ConversationID) {
    change(conversation) { $0.outgoing.removeAll { $0.id == id && $0.error != nil } }
  }

  private func deliver(_ message: OutgoingMessage, _ conversation: ConversationID) async {
    do throws(APIError) {
      let sent = try await transmit(message, conversation)
      change(conversation) { $0.outgoing.removeAll { $0.id == message.id } }
      await tell(conversation, .sent(sent))
    } catch {
      // Déconnexion pendant l'envoi : ce message n'est plus à personne
      guard outgoing(conversation).contains(where: { $0.id == message.id }) else { return }
      update(message.id, conversation) { $0.error = error.message }
      if error == .sessionEnded { return onSessionEnded() }
      if case .refused = error { await tell(conversation, .refused) }
    }
  }

  private func tell(_ conversation: ConversationID, _ event: Event) async {
    if let listener, listener.conversation == conversation { await listener.receive(event) }
  }

  private func transmit(
    _ message: OutgoingMessage, _ conversation: ConversationID
  ) async throws(APIError) -> Message {
    guard case .video(let video) = message.attachment else {
      return try await api.send(message: message, to: conversation)
    }
    let id = message.id
    let videoID: String
    if let deposited = message.depositedID {
      videoID = deposited
    } else {
      update(id, conversation) { $0.progress = 0 }
      videoID = try await api.deposit(video, path: conversation.path) { progress in
        Task { @MainActor [weak self] in self?.advance(id, conversation, to: progress) }
      }
      update(id, conversation) { $0.depositedID = videoID }
    }
    do throws(APIError) {
      return try await api.complete(
        videoID: videoID, text: message.text, to: conversation, key: id)
    } catch {
      // Refus définitif : le prochain essai redépose la vidéo. Panne passagère : elle est gardée.
      if error.isFinal { update(id, conversation) { $0.depositedID = nil } }
      throw error
    }
  }

  /// De pour cent en pour cent : l'écran n'est pas redessiné à chaque paquet, et un retardataire ne fait pas reculer.
  private func advance(_ id: String, _ conversation: ConversationID, to progress: Double) {
    update(id, conversation) {
      if progress >= ($0.progress ?? 0) + 0.01 { $0.progress = progress }
    }
  }

  private func update(
    _ id: String, _ conversation: ConversationID, _ change: (inout OutgoingMessage) -> Void
  ) {
    guard let index = outgoing(conversation).firstIndex(where: { $0.id == id }) else { return }
    self.change(conversation) { change(&$0.outgoing[index]) }
  }

  private func change(_ conversation: ConversationID, _ change: (inout MessageThread) -> Void) {
    let before = threads[conversation.key] ?? MessageThread()
    var after = before
    change(&after)
    guard after != before else { return }
    threads[conversation.key] = after == MessageThread() ? nil : after
    // La progression et les échecs ne se gardent pas : inutile d'écrire à chaque paquet
    if Self.kept(after) != Self.kept(before) { store?.save(after, key: conversation.key) }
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
