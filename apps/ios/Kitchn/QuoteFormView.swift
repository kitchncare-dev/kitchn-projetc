import KitchnCore
import SwiftUI

/// Devis du technicien, nouvelle version ou créneaux seuls. Présenté en feuille au-dessus de la mission.
struct QuoteFormView: View {
  @State private var form: QuoteForm
  @FocusState private var focus: QuoteForm.Field?
  private let onSent: @MainActor () async -> Void
  @Environment(\.dismiss) private var dismiss

  init(
    session: AppSession, missionID: String, quote: Quote?,
    onSent: @escaping @MainActor () async -> Void
  ) {
    _form = State(
      initialValue: QuoteForm(
        session: session, missionID: missionID, quote: quote, now: .current))
    self.onSent = onSent
  }

  var body: some View {
    NavigationStack {
      Form {
        if form.mode == .revision {
          Section {
            Text(
              "Le client a rouvert le devis : proposez de nouveaux créneaux, et ajustez les lignes si besoin."
            )
          }
        }
        if form.mode != .slots { lines }
        if form.mode == .first { availability }
        if form.showsSlots { slots }
        if form.mode != .slots {
          Section("Message au client (facultatif)") {
            TextField("Message", text: $form.note, axis: .vertical)
              .lineLimit(3...8)
              .accessibilityLabel("Message au client, facultatif")
          }
        }
        Section {
          if let error = form.error { FormError(message: error) }
          PrimaryButton(sendTitle, isRunning: form.isSending) {
            focus = nil
            await form.send()
            guard form.isSent else { return }
            await onSent()
            dismiss()
          }
        } footer: {
          Text(
            form.mode == .slots
              ? "Le prix du devis ne change pas." : "Le total et la TVA sont calculés à l'envoi.")
        }
      }
      .scrollContentBackground(.hidden)
      .scrollDismissesKeyboard(.interactively)
      .background(Color(.paper))
      .navigationTitle(form.mode == .slots ? "Vos créneaux" : "Devis")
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
    // Un premier devis est gardé sur le téléphone ; le reste serait perdu par un geste
    .interactiveDismissDisabled(form.isSending || form.mode != .first)
  }

  private var sendTitle: String {
    switch form.mode {
    case .first: "Envoyer le devis"
    case .revision: "Envoyer la nouvelle version"
    case .slots: "Envoyer les créneaux"
    }
  }

  // MARK: Lignes

  @ViewBuilder private var lines: some View {
    ForEach($form.lines) { $line in
      Section(line.kind.label) {
        LabeledField("Libellé") {
          TextField("Libellé", text: $line.label)
            .focused($focus, equals: .label(line.id))
        }
        fieldError(.label(line.id))
        LabeledField("Quantité") {
          TextField("1", text: $line.quantity)
            .keyboardType(.decimalPad)
            .monospacedDigit()
            .focused($focus, equals: .quantity(line.id))
        }
        fieldError(.quantity(line.id))
        LabeledField("Prix unitaire hors taxes, en euros") {
          TextField("45,50", text: $line.price)
            .keyboardType(.decimalPad)
            .monospacedDigit()
            .focused($focus, equals: .price(line.id))
        }
        fieldError(.price(line.id))
        Picker("TVA", selection: $line.vat) {
          ForEach(QuoteForm.vatRates, id: \.self) { Text(QuoteForm.vatLabel($0)).tag($0) }
        }
        Button("Retirer cette ligne", role: .destructive) {
          focus = nil
          form.removeLine(line.id)
        }
        .frame(minHeight: 44)
      }
    }
    Section {
      fieldError(.lines)
      Button("Ajouter une pièce") { form.addLine(.part) }
        .frame(minHeight: 44)
      Button("Ajouter de la main-d'œuvre") { form.addLine(.labor) }
        .frame(minHeight: 44)
    }
    .disabled(!form.canAddLine)
  }

  @ViewBuilder private func fieldError(_ field: QuoteForm.Field) -> some View {
    if let error = form.errors[field] {
      Label(error, systemImage: "exclamationmark.circle")
        .font(.subheadline)
        .foregroundStyle(Color(.danger))
    }
  }

  // MARK: Rendez-vous

  private var availability: some View {
    Section {
      Toggle("Tout de suite, pendant cette visite", isOn: $form.isImmediate)
        .tint(Color.accentColor)
    } header: {
      Text("Quand pouvez-vous intervenir ?")
    } footer: {
      if form.isImmediate {
        Text(
          "Le client peut accepter et vous réparez sur place. S'il préfère planifier, vous lui proposerez vos créneaux ensuite."
        )
      }
    }
  }

  private var slots: some View {
    Section {
      ForEach($form.slots) { $slot in
        DatePicker("À partir de", selection: $slot.proposal.start, in: slot.proposal.range)
          // L'établissement est en Île-de-France, où que soit le téléphone
          .environment(\.timeZone, .paris)
        Picker("Pendant", selection: $slot.proposal.duration) {
          ForEach(SlotProposal.durations, id: \.self) { Text("\($0) h").tag($0) }
        }
        if form.slots.count > 1 {
          Button("Retirer ce créneau", role: .destructive) { form.removeSlot(slot.id) }
            .frame(minHeight: 44)
        }
      }
      fieldError(.slots)
      if form.canAddSlot {
        Button("Ajouter un créneau", systemImage: "clock") { form.addSlot() }
          .frame(minHeight: 44)
      }
    } header: {
      Text("Vos créneaux pour la réparation")
    }
  }
}
