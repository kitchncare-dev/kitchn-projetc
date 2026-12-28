import KitchnCore
import SwiftUI

/// Messages échangés avec le technicien d'une demande.
struct ConversationView: View {
  private static let bottom = "bottom"

  let technician: String
  let library: MediaLibrary
  @State private var screen: ConversationScreen
  @State private var isAtBottom = true
  @State private var hasMessageBelow = false
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, requestID: String, technician: String, library: MediaLibrary) {
    self.technician = technician
    self.library = library
    _screen = State(initialValue: ConversationScreen(session: session, requestID: requestID))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle(technician)
      .navigationBarTitleDisplayMode(.inline)
      .toolbarVisibility(.hidden, for: .tabBar)
      .onChange(of: screen.isSendingVideo) { _, isSending in
        UIApplication.shared.isIdleTimerDisabled = isSending
      }
      .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
      .task(id: scenePhase == .active) {
        if scenePhase == .active { await screen.follow() }
      }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .loaded:
      VStack(spacing: 0) {
        if let warning = screen.warning {
          WarningRow(message: warning)
            .padding(8)
        }
        messages
        if screen.canSend {
          MessageComposer(screen: screen)
        } else {
          Text(screen.isOpen ? "Votre rôle ne permet pas d'écrire." : "Conversation terminée.")
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
            .padding()
        }
      }
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    }
  }

  private var messages: some View {
    ScrollViewReader { scroller in
      ScrollView {
        LazyVStack(spacing: 12) {
          Text(rules)
            .font(.footnote)
            .multilineTextAlignment(.center)
            .foregroundStyle(Color(.inkMuted))
          ForEach(screen.rows) { row in
            if row.isFirstUnread { NewMarker() }
            MessageBubble(row: row, library: library) {
              await screen.retry(row.id)
            } discard: {
              screen.discard(row.id)
            }
          }
          Color.clear
            .frame(height: 1)
            .id(Self.bottom)
        }
        .padding(.horizontal)
        .padding(.top)
      }
      .defaultScrollAnchor(.bottom)
      .scrollDismissesKeyboard(.interactively)
      .onScrollGeometryChange(for: Bool.self) { geometry in
        geometry.visibleRect.maxY >= geometry.contentSize.height - 48
      } action: { _, isAtBottom in
        self.isAtBottom = isAtBottom
        if isAtBottom { hasMessageBelow = false }
      }
      .onAppear {
        if let unread = screen.rows.first(where: \.isFirstUnread) {
          scroller.scrollTo(unread.id, anchor: .center)
        }
      }
      .onChange(of: screen.rows.last?.id) {
        guard let last = screen.rows.last else { return }
        // Son propre message ramène en bas ; celui d'un autre ne déplace pas qui relit plus haut
        if isAtBottom || last.status == .sending {
          withAnimation { scroller.scrollTo(Self.bottom, anchor: .bottom) }
        } else if !last.isOurs {
          hasMessageBelow = true
        }
      }
      .overlay(alignment: .bottom) {
        if hasMessageBelow {
          Button("Nouveau message", systemImage: "arrow.down") {
            withAnimation { scroller.scrollTo(Self.bottom, anchor: .bottom) }
          }
          .buttonStyle(.borderedProminent)
          .buttonBorderShape(.capsule)
          .padding(8)
        }
      }
    }
  }

  private var rules: String {
    if screen.hiddenCount > 0 { return "Seuls les derniers messages sont affichés." }
    let rules = "Liens, e-mails et numéros de téléphone ne sont pas acceptés."
    return screen.rows.isEmpty
      ? "Aucun message pour l'instant. Précisez un accès, un horaire, ou envoyez une photo. \(rules)"
      : rules
  }
}

private struct NewMarker: View {
  var body: some View {
    HStack(spacing: 12) {
      line
      Text("Nouveau")
        .font(.subheadline.weight(.medium))
        .foregroundStyle(Color.accentColor)
      line
    }
  }

  private var line: some View {
    Rectangle()
      .fill(Color.accentColor)
      .frame(height: 1)
      .accessibilityHidden(true)
  }
}

private struct MessageBubble: View {
  let row: ConversationScreen.Row
  let library: MediaLibrary
  let retry: @MainActor () async -> Void
  let discard: @MainActor () -> Void

  var body: some View {
    VStack(alignment: row.isOurs ? .trailing : .leading, spacing: 4) {
      if let header = row.header {
        Text(header)
          .font(.footnote)
          .foregroundStyle(Color(.inkMuted))
      }
      if let media = row.media { MediaTile(media: media, library: library, side: 180) }
      if let attachment = row.attachment {
        AttachmentThumbnail(attachment: attachment, side: 180)
      }
      if let text = row.text {
        Text(text)
          .foregroundStyle(row.isOurs ? Color(.paper) : Color(.ink))
          .padding(.horizontal, 14)
          .padding(.vertical, 10)
          .background(
            row.isOurs ? Color(.ink) : Color(.ink).opacity(0.08), in: .rect(cornerRadius: 18))
      }
      status
    }
    .frame(maxWidth: .infinity, alignment: row.isOurs ? .trailing : .leading)
    .padding(row.isOurs ? .leading : .trailing, 48)
  }

  @ViewBuilder private var status: some View {
    switch row.status {
    case .sent: EmptyView()
    case .held: note("Envoi dans quelques secondes…")
    case .sending:
      if let progress = row.progress {
        ProgressView(value: progress)
          .tint(Color(.ink))
          .frame(width: 180)
          .accessibilityLabel("Envoi de la vidéo")
        note("Envoi… Gardez l'application ouverte.")
      } else {
        note("Envoi…")
      }
    case .failed(let message):
      FormError(message: message)
        .font(.footnote)
      HStack(spacing: 24) {
        Button("Réessayer") { Task { await retry() } }
        Button("Supprimer", role: .destructive, action: discard)
      }
      .font(.subheadline)
      .frame(minHeight: 44)
    }
  }

  private func note(_ text: String) -> some View {
    Text(text)
      .font(.footnote)
      .foregroundStyle(Color(.inkMuted))
  }
}
