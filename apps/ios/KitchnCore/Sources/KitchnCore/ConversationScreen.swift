import Foundation
import Observation

/// Messagerie d'une demande, vue par le restaurateur ou par son technicien.
@MainActor
@Observable
public final class ConversationScreen {
  public enum State: Equatable, Sendable {
    case loading
    case loaded
    case failed(message: String)
  }

  /// Message prêt à afficher.
  public struct Row: Equatable, Identifiable, Sendable {
    public enum Status: Equatable, Sendable {
      case sent
      /// Retenu quelques secondes par l'API
      case held
      case sending
      case failed(message: String)
    }

    public let id: String
    /// Du côté de la personne : à droite
    public let isOurs: Bool
    /// Auteur et heure ; absent quand le message suit de près un autre de la même personne
    public let header: String?
    public let text: String?
    public let media: Media?
    /// Média en cours d'envoi
    public let attachment: Attachment?
    /// Part de la vidéo déjà envoyée, de 0 à 1
    public let progress: Double?
    public let status: Status
    /// Le repère « Nouveau » se place au-dessus
    public let isFirstUnread: Bool
  }

  public static let maximumLength = 2000
  private static let quickest = Duration.seconds(5)
  private static let slowest = Duration.seconds(15)

  public private(set) var state = State.loading
  public private(set) var isOpen = false
  public private(set) var canSend = false
  /// Dernière relecture échouée : des messages manquent peut-être
  public private(set) var warning: String?
  /// `nil` : pas de vidéo possible, ou pas encore su
  public var videoLimits: VideoLimits? { limits.flatMap { $0.isEnabled ? $0 : nil } }

  private var items: [Message] = []
  private var held: [Message] = []
  private var total = 0
  private var limits: VideoLimits?
  private var firstUnreadID: String?
  /// Dernier message lu par une relecture. Un message envoyé d'ici ne l'avance pas : un autre a pu arriver avant lui.
  private var cursor: String?
  /// Messages reçus déjà signalés comme lus
  private var readCount: Int?
  private let session: AppSession
  private let conversation: ConversationID

  public init(session: AppSession, conversation: ConversationID) {
    self.session = session
    self.conversation = conversation
  }

  // MARK: Affichage

  /// Messages plus anciens que ceux affichés
  public var hiddenCount: Int { max(0, total - items.count) }

  public var rows: [Row] {
    var rows: [Row] = []
    var previous: Message?
    for message in items {
      let isFirstUnread = message.id == firstUnreadID
      let follows = previous.map { isFollowed($0, by: message) } ?? false
      rows.append(
        row(message, showsHeader: isFirstUnread || !follows, isFirstUnread: isFirstUnread))
      previous = message
    }
    rows += held.map { row($0, showsHeader: false, isFirstUnread: false) }
    rows += outbox.outgoing(conversation).map { message in
      Row(
        id: message.id, isOurs: true, header: nil, text: message.text.isEmpty ? nil : message.text,
        media: nil, attachment: message.attachment, progress: message.progress,
        status: message.error.map { .failed(message: $0) } ?? .sending, isFirstUnread: false)
    }
    return rows
  }

  private func isFollowed(_ message: Message, by next: Message) -> Bool {
    message.side == next.side && message.author == next.author
      && next.date.timeIntervalSince(message.date) < 5 * 60
  }

  private func row(_ message: Message, showsHeader: Bool, isFirstUnread: Bool) -> Row {
    let path = "\(conversation.path)/\(message.id)/photo"
    let author = message.isMine ? "Vous" : message.author
    return Row(
      id: message.id, isOurs: message.side == conversation.side,
      header: showsHeader ? "\(author) · \(message.date.recent())" : nil,
      text: message.text, media: message.media?.media(path: path), attachment: nil, progress: nil,
      status: message.heldUntil == nil ? .sent : .held, isFirstUnread: isFirstUnread)
  }

  // MARK: Lecture

  /// Tant que la messagerie est à l'écran : toutes les 5 secondes, puis jusqu'à 15 quand rien n'arrive.
  public func follow() async {
    var pause = Self.quickest
    await refresh()
    while !Task.isCancelled {
      try? await Task.sleep(for: pause)
      guard !Task.isCancelled else { return }
      let last = cursor
      await refresh()
      pause = cursor == last ? min(pause + .seconds(2), Self.slowest) : Self.quickest
    }
  }

  public func refresh() async {
    outbox.listen(to: conversation) { [weak self] in await self?.receive($0) }
    if case .failed = state { state = .loading }
    // Une vidéo change d'état sans nouveau message : la conversation est alors relue en entier
    let isPreparing = items.contains { $0.media?.media(path: "").state == .preparing }
    do throws(APIError) {
      merge(
        try await session.api.messages(
          conversation, after: isPreparing ? nil : cursor))
      warning = nil
    } catch {
      guard !Task.isCancelled else { return }
      switch (error, state) {
      case (.sessionEnded, _): session.end()
      case (_, .loaded): warning = error.message
      default: state = .failed(message: error.message)
      }
      return
    }
    await markRead()
    if canSend, limits == nil { limits = try? await session.api.videoLimits() }
  }

  private func merge(_ next: Conversation) {
    var known = Dictionary(items.map { ($0.id, $0) }) { _, last in last }
    for message in next.items { known[message.id] = message }
    for id in next.withdrawn { known[id] = nil }
    items = known.values.sorted { ($0.date, $0.id) < ($1.date, $1.id) }
    held = next.held.filter { known[$0.id] == nil }
    isOpen = next.isOpen
    canSend = next.allowedActions.contains("send_message")
    total = next.total
    cursor = next.items.last?.id ?? cursor
    // À la première lecture seulement : le repère ne bouge plus ensuite
    if state != .loaded, next.unreadCount > 0 {
      let received = items.filter { $0.side != conversation.side }
      firstUnreadID = received.suffix(next.unreadCount).first?.id
    }
    state = .loaded
  }

  /// Échec sans conséquence : la prochaine relecture recommence.
  private func markRead() async {
    let received = items.count { $0.side != conversation.side }
    guard received != readCount else { return }
    if (try? await session.api.markRead(conversation)) != nil { readCount = received }
  }

  // MARK: Envoi

  /// Gardé au fur et à mesure : quitter la conversation, ou l'application, ne le perd pas.
  public var draft: MessageDraft {
    get { outbox.draft(conversation) }
    set { outbox.set(draft: newValue, for: conversation) }
  }

  /// Le message apparaît tout de suite ; il est envoyé ou marqué en échec ensuite, même conversation quittée.
  public func send() async { await outbox.sendDraft(conversation) }
  public func retry(_ id: String) async { await outbox.retry(id, conversation) }
  public func discard(_ id: String) { outbox.discard(id, conversation) }

  private var outbox: MessageOutbox { session.outbox }

  private func receive(_ event: MessageOutbox.Event) async {
    switch event {
    case .sent(let message) where message.heldUntil != nil:
      held.removeAll { $0.id == message.id }
      held.append(message)
    case .sent(let message):
      guard !items.contains(where: { $0.id == message.id }) else { return }
      items.append(message)
      total += 1
    case .refused: await refresh()
    }
  }
}
