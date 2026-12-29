import SwiftUI

/// Action principale d'un écran, avec son attente. Une seule par écran.
struct PrimaryButton: View {
  private let title: String
  private let icon: String?
  private let isRunning: Bool
  private let action: @MainActor () async -> Void

  init(
    _ title: String, icon: String? = nil, isRunning: Bool = false,
    action: @escaping @MainActor () async -> Void
  ) {
    self.title = title
    self.icon = icon
    self.isRunning = isRunning
    self.action = action
  }

  var body: some View {
    Button {
      Task { await action() }
    } label: {
      ZStack {
        HStack(spacing: 8) {
          if let icon { Image(systemName: icon) }
          Text(title)
        }
        .opacity(isRunning ? 0 : 1)
        if isRunning {
          ProgressView()
            .tint(Color(.paper))
        }
      }
    }
    .buttonStyle(.primary)
    .allowsHitTesting(!isRunning)
    .accessibilityLabel(isRunning ? "\(title), en cours" : title)
  }
}

/// Champ du site : libellé au-dessus, contour, cuivre pendant la saisie.
struct LabeledField<Field: View>: View {
  private let label: String
  private let field: Field
  @FocusState private var isFocused: Bool

  init(_ label: String, @ViewBuilder field: () -> Field) {
    self.label = label
    self.field = field()
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(label)
        .font(.metaEmphasis)
        .foregroundStyle(Color(.ink))
        .accessibilityHidden(true)
      field
        .focused($isFocused)
        .padding(.vertical, 8)
        .accessibilityLabel(label)
        .fieldBox(isFocused ? Color.accentColor : Color(.fieldLine))
        // Un appui sur le bord du champ ouvre aussi le clavier
        .onTapGesture { isFocused = true }
    }
    .bare()
  }
}

/// Erreur d'un formulaire, lue par VoiceOver dès qu'elle apparaît ou change.
struct FormError: View {
  let message: String

  var body: some View {
    Label(message, systemImage: "exclamationmark.circle")
      .foregroundStyle(Color(.danger))
      .onAppear { announce(message) }
      .onChange(of: message) { _, new in announce(new) }
  }

  private func announce(_ text: String) {
    AccessibilityNotification.Announcement(text).post()
  }
}
