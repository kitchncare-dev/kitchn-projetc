import KitchnCore
import SwiftUI

/// Écran d'où part le signalement d'un avis.
@MainActor
protocol ReviewReporter: AnyObject {
  var isReporting: Bool { get }
  var reportError: String? { get }
}

extension PastMissionScreen: ReviewReporter {}
extension ReviewList: ReviewReporter {}

/// Signalement d'un avis injurieux à l'administration, présenté en feuille.
struct ReportReviewView: View {
  let reporter: any ReviewReporter
  /// Rend `true` si l'administration est saisie
  let report: @MainActor (_ reason: String) async -> Bool
  @State private var reason = ""
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Section {
          TextField("Motif", text: $reason, axis: .vertical)
            .lineLimit(3...8)
            .accessibilityLabel("Motif, facultatif")
        } header: {
          Text("Motif (facultatif)")
        } footer: {
          Text(
            "Pour un commentaire injurieux ou insultant. L'administration le relit et peut le masquer ; les notes restent."
          )
        }
        Section {
          if let error = reporter.reportError { FormError(message: error) }
          PrimaryButton("Signaler cet avis", isRunning: reporter.isReporting) {
            if await report(reason) { dismiss() }
          }
        }
      }
      .scrollContentBackground(.hidden)
      .scrollDismissesKeyboard(.interactively)
      .background(Color(.paper))
      .navigationTitle("Signaler un avis")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(reporter.isReporting)
        }
      }
    }
    .interactiveDismissDisabled(reporter.isReporting)
  }
}
