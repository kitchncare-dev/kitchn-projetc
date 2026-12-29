import KitchnCore
import SwiftUI

/// Avancement d'une demande et son urgence ; l'une sous l'autre quand le texte est grand.
struct RequestPills: View {
  let label: String
  let request: ServiceRequest
  var needsAction = false

  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 8) { pills }
      VStack(alignment: .leading, spacing: 8) { pills }
    }
  }

  @ViewBuilder private var pills: some View {
    Pill(label, tone: tone)
    if request.isUrgent { Pill("Urgente", tone: .danger) }
  }

  /// Mêmes tons que sur le site : cuivre si une décision est attendue, à l'encre avec un technicien, rouge sans.
  private var tone: Pill.Tone {
    if needsAction { return .action }
    return switch request.status {
    case .assigned, .inProgress: .ink
    case .noTechnician, .cancelled: .danger
    case .completed: .success
    case .draft, .submitted, .unknown: .neutral
    }
  }
}

/// Statut en pilule, avec sa pastille.
struct Pill: View {
  enum Tone { case neutral, action, ink, success, danger }

  private let label: String
  private let tone: Tone

  init(_ label: String, tone: Tone) {
    self.label = label
    self.tone = tone
  }

  var body: some View {
    HStack(spacing: 8) {
      Circle()
        .fill(dot)
        .frame(width: 8, height: 8)
      Text(label)
        .font(.metaEmphasis)
        .multilineTextAlignment(.leading)
    }
    .foregroundStyle(foreground)
    .padding(.horizontal, 12)
    .padding(.vertical, 4)
    .background(background, in: .rect(cornerRadius: 15))
    .overlay {
      if tone == .success {
        RoundedRectangle(cornerRadius: 15)
          .strokeBorder(Color(.hairline))
      }
    }
  }

  private var foreground: Color {
    switch tone {
    case .neutral: Color(.ink)
    case .action: Color(.onAccent)
    case .ink: Color(.paper)
    case .success: Color(.inkMuted)
    case .danger: Color(.danger)
    }
  }

  private var dot: Color {
    switch tone {
    case .neutral: Color(.inkMuted)
    case .success: Color(.success)
    case .action, .ink, .danger: foreground
    }
  }

  private var background: Color {
    switch tone {
    case .neutral: Color(.subtle)
    case .action: Color.accentColor
    case .ink: Color(.ink)
    case .success: .clear
    case .danger: Color(.danger).opacity(0.1)
    }
  }
}

/// Mène à la conversation : messages non lus, brouillon ou envoi en attente.
struct MessagesRow: View {
  let session: AppSession
  let conversation: ConversationID
  let counterpart: String
  let unread: Int?
  let library: MediaLibrary

  var body: some View {
    NavigationLink {
      ConversationView(
        session: session, conversation: conversation, counterpart: counterpart, library: library)
    } label: {
      HStack(spacing: 12) {
        Image(systemName: "bubble.left.and.bubble.right")
          .accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 2) {
          Text("Messages")
            .font(.emphasis)
          if let notice = session.outbox.notice(for: conversation) {
            Text(notice)
              .font(.meta)
              .foregroundStyle(Color(.inkMuted))
          }
        }
        Spacer(minLength: 0)
        if let unread, unread > 0 {
          Text(unread, format: .number)
            .font(.metaEmphasis)
            .foregroundStyle(Color(.onAccent))
            .frame(minWidth: 26, minHeight: 26)
            .background(Color.accentColor, in: .capsule)
            .accessibilityLabel("\(unread) non lus")
        }
      }
    }
    .buttonStyle(.open)
  }
}

/// Dernière lecture échouée : ce qui est affiché reste lisible, mais n'est peut-être plus à jour.
struct WarningRow: View {
  let message: String

  var body: some View {
    Label(message, systemImage: "wifi.exclamationmark")
      .font(.meta)
      .foregroundStyle(Color(.inkMuted))
      .bare()
  }
}

/// Rien n'a pu être lu.
struct LoadFailure: View {
  let message: String
  let retry: @MainActor () async -> Void

  var body: some View {
    EmptyState("Chargement impossible", icon: "wifi.exclamationmark", message: message) {
      PrimaryButton("Réessayer", action: retry)
    }
  }
}

/// Le même échec, quand il occupe tout l'écran.
struct FailureScreen: View {
  let message: String
  let retry: @MainActor () async -> Void

  var body: some View {
    Screen { LoadFailure(message: message, retry: retry) }
  }
}
