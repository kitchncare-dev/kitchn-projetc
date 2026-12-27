import KitchnCore
import SwiftUI

/// Avancement d'une demande et son urgence ; l'une sous l'autre quand le texte est grand.
struct RequestPills: View {
  let label: String
  let request: ServiceRequest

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

  /// Mêmes tons que sur le site : à l'encre quand un technicien est attribué, en rouge sans technicien.
  private var tone: Pill.Tone {
    switch request.status {
    case .assigned, .inProgress: .ink
    case .noTechnician, .cancelled: .danger
    case .draft, .submitted, .completed, .unknown: .neutral
    }
  }
}

private struct Pill: View {
  enum Tone { case neutral, ink, danger }

  private let label: String
  private let tone: Tone

  init(_ label: String, tone: Tone) {
    self.label = label
    self.tone = tone
  }

  var body: some View {
    Text(label)
      .font(.subheadline.weight(.medium))
      .foregroundStyle(foreground)
      .padding(.horizontal, 10)
      .padding(.vertical, 4)
      .background(background, in: .rect(cornerRadius: 14))
  }

  private var foreground: Color {
    switch tone {
    case .neutral: Color(.ink)
    case .ink: Color(.paper)
    case .danger: Color(.danger)
    }
  }

  private var background: Color {
    switch tone {
    case .neutral: Color(.ink).opacity(0.08)
    case .ink: Color(.ink)
    case .danger: Color(.danger).opacity(0.1)
    }
  }
}

/// Dernière lecture échouée : ce qui est affiché reste lisible, mais n'est peut-être plus à jour.
struct WarningRow: View {
  let message: String

  var body: some View {
    Label(message, systemImage: "wifi.exclamationmark")
      .font(.subheadline)
      .foregroundStyle(Color(.inkMuted))
  }
}

/// Rien n'a pu être lu.
struct LoadFailure: View {
  let message: String
  let retry: @MainActor () async -> Void

  var body: some View {
    ContentUnavailableView {
      Label("Chargement impossible", systemImage: "wifi.exclamationmark")
    } description: {
      Text(message)
    } actions: {
      PrimaryButton("Réessayer", action: retry)
    }
  }
}
