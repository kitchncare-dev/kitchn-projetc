import KitchnCore
import SwiftUI

/// Rapport rapide du technicien, avant le devis. Présenté en feuille ; la saisie est gardée si elle est fermée.
struct ReportView: View {
  @State private var form: ReportForm
  @FocusState private var isWriting: Bool
  private let onSent: @MainActor () async -> Void
  @Environment(\.dismiss) private var dismiss

  init(session: AppSession, missionID: String, onSent: @escaping @MainActor () async -> Void) {
    _form = State(initialValue: ReportForm(session: session, missionID: missionID))
    self.onSent = onSent
  }

  var body: some View {
    NavigationStack {
      Screen {
        Section("La cause de la panne est-elle trouvée ?") {
          ChoiceCards(selection: $form.isCauseIdentified, options: [true, false]) { answer in
            Text(answer == true ? "Oui, cause identifiée" : "Pas encore")
          }
        }
        Section {
          LabeledField("Constat") {
            TextField("Constat", text: $form.findings, axis: .vertical)
              .lineLimit(5...12)
              .focused($isWriting)
              .accessibilityIdentifier("findings")
          }
        } footer: {
          Text("Ce que vous avez vérifié et trouvé, en termes simples : le client le lira.")
        }
        Section {
          if let error = form.error { FormError(message: error) }
          PrimaryButton("Envoyer le rapport", isRunning: form.isSending) {
            isWriting = false
            await form.send()
            guard form.isSent else { return }
            await onSent()
            dismiss()
          }
          .bare()
        } footer: {
          Text("Il s'envoie une seule fois.")
        }
      }
      .scrollDismissesKeyboard(.interactively)
      .background(Color(.paper))
      .navigationTitle("Rapport rapide")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(form.isSending)
        }
        // Le clavier couvre le bouton d'envoi, et sa touche retour va à la ligne
        ToolbarItemGroup(placement: .keyboard) {
          Spacer()
          Button("OK") { isWriting = false }
        }
      }
    }
    .interactiveDismissDisabled(form.isSending)
  }
}
