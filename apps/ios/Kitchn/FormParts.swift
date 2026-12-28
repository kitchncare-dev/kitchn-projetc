import SwiftUI

/// Action principale d'un écran : encre sur papier, comme sur le site. Une seule par écran.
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
        .fontWeight(.medium)
        .opacity(isRunning ? 0 : 1)
        if isRunning {
          ProgressView()
            .tint(Color(.paper))
        }
      }
      .frame(maxWidth: .infinity)
      .foregroundStyle(Color(.paper))
    }
    .buttonStyle(.borderedProminent)
    .controlSize(.large)
    .tint(Color(.ink))
    .allowsHitTesting(!isRunning)
    .accessibilityLabel(isRunning ? "\(title), en cours" : title)
  }
}

/// Champ dont le libellé reste visible pendant la saisie.
struct LabeledField<Field: View>: View {
  private let label: String
  private let field: Field

  init(_ label: String, @ViewBuilder field: () -> Field) {
    self.label = label
    self.field = field()
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(label)
        .font(.subheadline)
        .foregroundStyle(Color(.inkMuted))
        .accessibilityHidden(true)
      field
        .frame(minHeight: 44)
        .accessibilityLabel(label)
    }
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
