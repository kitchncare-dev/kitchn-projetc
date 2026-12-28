import KitchnCore
import SwiftUI

/// Signalement d'un avis injurieux à l'administration, présenté en feuille.
struct ReportReviewView: View {
  let screen: PastMissionScreen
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
          if let error = screen.reportError { FormError(message: error) }
          PrimaryButton("Signaler cet avis", isRunning: screen.isReporting) {
            if await screen.reportReview(reason: reason) { dismiss() }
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
            .disabled(screen.isReporting)
        }
      }
    }
    .interactiveDismissDisabled(screen.isReporting)
  }
}
