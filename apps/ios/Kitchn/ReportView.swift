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
      Form {
        Section("La cause de la panne est-elle trouvée ?") {
          Picker("La cause de la panne est-elle trouvée ?", selection: $form.isCauseIdentified) {
            Text("Oui, cause identifiée").tag(true as Bool?)
            Text("Pas encore").tag(false as Bool?)
          }
          .pickerStyle(.inline)
          .labelsHidden()
        }
        Section {
          TextField("Constat", text: $form.findings, axis: .vertical)
            .lineLimit(5...12)
            .focused($isWriting)
            .accessibilityIdentifier("findings")
        } header: {
          Text("Constat")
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
        } footer: {
          Text("Il s'envoie une seule fois.")
        }
      }
      .scrollContentBackground(.hidden)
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
