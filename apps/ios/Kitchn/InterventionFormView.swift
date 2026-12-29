import KitchnCore
import SwiftUI

/// Compte rendu et fin de l'intervention. Présenté en feuille ; la saisie est gardée si elle est fermée.
struct InterventionFormView: View {
  @State private var form: InterventionForm
  @State private var isCompleting = false
  @FocusState private var focus: InterventionForm.Field?
  private let hasUnsentPhotos: Bool
  private let onSent: @MainActor (InterventionForm.Outcome) async -> Void
  @Environment(\.dismiss) private var dismiss

  init(
    session: AppSession, missionID: String, report: InterventionReport, hasUnsentPhotos: Bool,
    onSent: @escaping @MainActor (InterventionForm.Outcome) async -> Void
  ) {
    _form = State(
      initialValue: InterventionForm(session: session, missionID: missionID, report: report))
    self.hasUnsentPhotos = hasUnsentPhotos
    self.onSent = onSent
  }

  var body: some View {
    NavigationStack {
      Screen {
        Section {
          LabeledField("Travaux faits") {
            TextField("Travaux faits", text: $form.workDone, axis: .vertical)
              .lineLimit(4...12)
              .focused($focus, equals: .workDone)
              .accessibilityIdentifier("workDone")
          }
          fieldError(.workDone)
        } footer: {
          Text("En termes simples : le client le lira.")
        }
        Section("L'équipement fonctionne-t-il ?") {
          ChoiceCards(selection: $form.isBackInService, options: [true, false]) { answer in
            Text(answer == true ? "Oui, remis en service" : "Non, pas encore")
          }
          fieldError(.isBackInService)
        }
        parts
        LabeledField("Remarque, facultatif") {
          TextField("Réserve, conseil, suite à prévoir", text: $form.remark, axis: .vertical)
            .lineLimit(2...8)
        }
        Section {
          if let error = form.error { FormError(message: error) }
          PrimaryButton("Terminer l'intervention", isRunning: form.isSending) {
            focus = nil
            if form.check() { isCompleting = true }
          }
          .bare()
          .alert("Terminer l'intervention ?", isPresented: $isCompleting) {
            Button("Terminer") { send(completing: true) }
            Button("Retour", role: .cancel) {}
          } message: {
            Text(
              "La demande est clôturée et le client reçoit le compte rendu. Il ne sera plus modifiable.\(hasUnsentPhotos ? " Des photos ne sont pas encore envoyées : elles seraient perdues." : "")"
            )
          }
          Button("Enregistrer sans terminer") { send(completing: false) }
            .disabled(form.isSending)
        }
      }
      .scrollDismissesKeyboard(.interactively)
      .background(Color(.paper))
      .navigationTitle("Compte rendu")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(form.isSending)
        }
        // Le pavé numérique n'a pas de touche pour le fermer
        ToolbarItemGroup(placement: .keyboard) {
          Spacer()
          Button("OK") { focus = nil }
        }
      }
    }
    .interactiveDismissDisabled(form.isSending)
  }

  @ViewBuilder private var parts: some View {
    ForEach($form.parts) { $part in
      Section("Pièce remplacée") {
        LabeledField("Nom de la pièce") {
          TextField("Nom", text: $part.label)
            .focused($focus, equals: .label(part.id))
        }
        fieldError(.label(part.id))
        LabeledField("Référence, facultatif") { TextField("Référence", text: $part.reference) }
        LabeledField("Quantité") {
          TextField("1", text: $part.quantity)
            .keyboardType(.decimalPad)
            .monospacedDigit()
            .focused($focus, equals: .quantity(part.id))
        }
        fieldError(.quantity(part.id))
        Button("Retirer cette pièce", role: .destructive) {
          focus = nil
          form.removePart(part.id)
        }
      }
    }
    if form.canAddPart {
      Section {
        Button("Ajouter une pièce remplacée") { form.addPart() }
          .bare()
      }
    }
  }

  @ViewBuilder private func fieldError(_ field: InterventionForm.Field) -> some View {
    if let error = form.errors[field] {
      Label(error, systemImage: "exclamationmark.circle")
        .font(.meta)
        .foregroundStyle(Color(.danger))
    }
  }

  private func send(completing: Bool) {
    focus = nil
    Task {
      await form.send(completing: completing)
      guard let outcome = form.outcome else { return }
      await onSent(outcome)
      dismiss()
    }
  }
}
