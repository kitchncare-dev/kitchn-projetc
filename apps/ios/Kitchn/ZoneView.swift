import KitchnCore
import SwiftUI

/// Zone d'intervention du technicien. L'API localise l'adresse de départ à l'enregistrement.
struct ZoneView: View {
  @State private var form: ZoneForm
  @FocusState private var focus: ZoneForm.Field?

  init(session: AppSession) {
    _form = State(initialValue: ZoneForm(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Zone d'intervention")
      .navigationBarTitleDisplayMode(.inline)
      .task { await form.refresh() }
      .task(id: form.street) {
        // Une pause dans la frappe, plutôt qu'une recherche par lettre
        try? await Task.sleep(for: .milliseconds(300))
        if !Task.isCancelled { await form.suggestAddresses() }
      }
  }

  @ViewBuilder private var content: some View {
    switch form.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .failed(let message):
      LoadFailure(message: message) { await form.refresh() }
    case .loaded:
      Form {
        if !form.canEdit { LockedProfileNotice() }
        fields
          .disabled(!form.canEdit || form.isSaving)
      }
      .scrollContentBackground(.hidden)
      .scrollDismissesKeyboard(.interactively)
      .toolbar {
        // Le pavé numérique n'a pas de touche pour le fermer
        ToolbarItemGroup(placement: .keyboard) {
          Spacer()
          Button("OK") { focus = nil }
        }
      }
    }
  }

  @ViewBuilder private var fields: some View {
    Section {
      LabeledField("Numéro et rue") {
        TextField("4 rue des Artisans", text: $form.street)
          .textContentType(.streetAddressLine1)
          .focused($focus, equals: .street)
      }
      problem(.street)
      ForEach(form.suggestions) { suggestion in
        Button(suggestion.label, systemImage: "mappin.and.ellipse") {
          focus = nil
          form.choose(suggestion)
        }
        .frame(minHeight: 44)
      }
      LabeledField("Complément, facultatif") {
        TextField("Bâtiment, étage", text: $form.complement)
          .textContentType(.streetAddressLine2)
      }
      LabeledField("Code postal") {
        TextField("69007", text: $form.postalCode)
          .textContentType(.postalCode)
          .keyboardType(.numberPad)
          .monospacedDigit()
          .focused($focus, equals: .postalCode)
      }
      problem(.postalCode)
      LabeledField("Ville") {
        TextField("Lyon", text: $form.city)
          .textContentType(.addressCity)
          .focused($focus, equals: .city)
      }
      problem(.city)
    } header: {
      Text("Adresse de départ")
    } footer: {
      Text("Votre atelier ou votre domicile. Elle n'est jamais montrée aux clients.")
    }
    Section("Distance") {
      Stepper(value: $form.radius, in: ZoneForm.radii, step: 5) {
        LabeledContent("Rayon", value: "\(form.radius) km")
          .monospacedDigit()
      }
      LabeledField("Départements entiers, facultatif") {
        TextField("69, 2A", text: $form.departments)
          .keyboardType(.numbersAndPunctuation)
          .textInputAutocapitalization(.characters)
          .autocorrectionDisabled()
          .focused($focus, equals: .departments)
      }
      problem(.departments)
    }
    SaveSection(
      title: "Enregistrer la zone", saved: "Zone enregistrée", error: form.error,
      hasChanges: form.hasChanges, isSaving: form.isSaving, isSaved: form.isSaved
    ) {
      focus = nil
      await form.save()
    }
  }

  @ViewBuilder private func problem(_ field: ZoneForm.Field) -> some View {
    if let error = form.errors[field] {
      Label(error, systemImage: "exclamationmark.circle")
        .font(.subheadline)
        .foregroundStyle(Color(.danger))
    }
  }
}
