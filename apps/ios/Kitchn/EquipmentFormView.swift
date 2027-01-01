import KitchnCore
import SwiftUI

/// Ajout d'un équipement. Présenté en feuille, depuis la liste ou une demande.
struct EquipmentFormView: View {
  @State private var form: EquipmentForm
  @State private var isAbandoning = false
  private let onAdded: @MainActor (EquipmentForm.Added) -> Void
  @Environment(\.dismiss) private var dismiss

  init(
    session: AppSession, organizationID: String, establishmentID: String, canCreateLibrary: Bool,
    onAdded: @escaping @MainActor (EquipmentForm.Added) -> Void
  ) {
    _form = State(
      initialValue: EquipmentForm(
        session: session, organizationID: organizationID, establishmentID: establishmentID,
        canCreateLibrary: canCreateLibrary, readCodes: plateCodes))
    self.onAdded = onAdded
  }

  var body: some View {
    NavigationStack {
      content
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.paper))
        .navigationTitle("Nouvel équipement")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("Fermer") {
              if form.hasInput { isAbandoning = true } else { dismiss() }
            }
            .disabled(form.isSending)
          }
        }
    }
    .interactiveDismissDisabled(form.hasInput || form.isSending)
    .task { await form.load() }
    .alert("Fermer sans ajouter ?", isPresented: $isAbandoning) {
      Button("Fermer", role: .destructive) { dismiss() }
      Button("Continuer la saisie", role: .cancel) {}
    } message: {
      Text("Ce que vous venez de saisir sera perdu.")
    }
  }

  @ViewBuilder private var content: some View {
    switch form.state {
    case .loading:
      LoadingScreen()
    case .failed(let message):
      FailureScreen(message: message) { await form.load() }
    case .noLibrary:
      Screen {
        EmptyState(
          "Aucun rangement", icon: "archivebox",
          message:
            "Les équipements de cet établissement se rangent dans une bibliothèque. Demandez à un responsable de la créer."
        )
      }
    case .ready where form.asksForPlate:
      Screen { plateStep }
    case .ready:
      Screen {
        PlateStatus(form: form)
        kind
        if !form.attributes.isEmpty { attributes }
        identity
        PlateDetails(plate: form.plate)
          .autocorrectionDisabled()
        if form.quantity == 1 { photo }
        sending
      }
      .scrollDismissesKeyboard(.interactively)
      .disabled(form.isSending)
    }
  }

  /// Première étape, facultative : la lecture continue pendant la suite.
  private var plateStep: some View {
    Section {
      Text(
        "La marque, le modèle et le numéro de série se remplissent pendant que vous continuez. La plaque est souvent à l'arrière de l'appareil ou dans la porte."
      )
      PhotoPicker {
        form.scan($0)
        form.passPlate()
      } refuse: {
        form.report($0)
      }
      if let error = form.error { FormError(message: error) }
      Button("Continuer sans plaque") { form.passPlate() }
        .buttonStyle(.textLink)
    } header: {
      Text("Photographiez la plaque")
    }
  }

  private var kind: some View {
    Section {
      NavigationLink {
        EquipmentKindPicker(form: form)
      } label: {
        Text(form.kind?.name ?? "Choisir le type")
          .font(.emphasis)
      }
      .buttonStyle(.open)
      .fieldBox()
      .bare()
      PlateNote(form: form, field: .type)
      if case .custom = form.kind {
        MenuField(
          "Il produit", current: form.thermal?.label ?? "Choisir", selection: $form.thermal
        ) {
          Text("Choisir").tag(EquipmentForm.Thermal?.none)
          ForEach(EquipmentForm.Thermal.allCases, id: \.self) { Text($0.label).tag(Optional($0)) }
        }
      }
      if form.libraries.count > 1 {
        MenuField(
          "Rangement", current: form.libraries.first { $0.id == form.libraryID }?.name ?? "Choisir",
          selection: $form.libraryID
        ) {
          ForEach(form.libraries) { Text($0.name).tag(Optional($0.id)) }
        }
      }
      QuantityField(
        label: "Appareils identiques", text: "\(form.quantity)", value: $form.quantity,
        range: EquipmentForm.quantities)
    } header: {
      Text("Type d'équipement")
    } footer: {
      if form.quantity > 1 {
        Text("Une fiche par appareil : vous y ajouterez chaque numéro de série.")
      } else if form.createsLibrary {
        Text("Il sera rangé dans une nouvelle bibliothèque « Cuisine ».")
      }
    }
  }

  private var attributes: some View {
    Section("Caractéristiques") {
      ForEach(form.attributes) { attribute in
        let title = attribute.isRequired ? attribute.title : "\(attribute.title), facultatif"
        if let choices = attribute.choices {
          let choice = value(of: attribute)
          MenuField(
            title, current: choice.wrappedValue.isEmpty ? "Choisir" : choice.wrappedValue,
            selection: choice
          ) {
            Text("Choisir").tag("")
            ForEach(choices, id: \.self) { Text($0).tag($0) }
          }
        } else {
          LabeledField(title) {
            TextField(title, text: value(of: attribute))
              .keyboardType(attribute.isNumber ? .numbersAndPunctuation : .default)
          }
        }
      }
    }
  }

  private func value(of attribute: TypeAttribute) -> Binding<String> {
    Binding {
      form.values[attribute.id] ?? ""
    } set: {
      form.values[attribute.id] = $0
    }
  }

  private var identity: some View {
    Section("Pour le reconnaître (facultatif)") {
      LabeledField("Marque") {
        TextField("Marque", text: $form.brand)
          .accessibilityIdentifier("brand")
      }
      .task(id: form.brand) {
        // Une courte pause : pas un appel par lettre
        try? await Task.sleep(for: .milliseconds(250))
        if !Task.isCancelled { await form.suggestBrands() }
      }
      PlateNote(form: form, field: .brand)
      ForEach(form.brandSuggestions) { brand in
        Button(brand.name) { form.choose(brand) }
          .buttonStyle(.chip)
      }
      LabeledField("Modèle") { TextField("Modèle", text: $form.model) }
      PlateNote(form: form, field: .model)
      if form.quantity == 1 {
        LabeledField("Numéro de série") {
          TextField("Numéro de série", text: $form.serialNumber)
            .textInputAutocapitalization(.characters)
        }
        PlateNote(form: form, field: .serial)
      }
      LabeledField("Puissance (kW)") {
        TextField("7,5", text: $form.power).keyboardType(.decimalPad)
      }
      PlateNote(form: form, field: .power)
      LabeledField("Emplacement") {
        TextField("Cuisine, à gauche de la plonge", text: $form.location)
      }
      LabeledField("Nom") { TextField("Four du fond", text: $form.name) }
    }
    .autocorrectionDisabled()
  }

  private var photo: some View {
    Section("Photo (facultatif)") {
      if let photo = form.photo {
        HStack {
          PhotoThumbnail(photo: photo, side: 56)
          Spacer()
          Button("Retirer la photo", role: .destructive) { form.photo = nil }
            .buttonStyle(.textLink)
        }
      } else {
        PhotoPicker {
          form.photo = $0
        } refuse: {
          form.report($0)
        }
      }
    }
  }

  private var sending: some View {
    Section {
      if let error = form.error { FormError(message: error) }
      PrimaryButton("Ajouter l'équipement", isRunning: form.isSending) {
        guard let added = await form.send() else { return }
        onAdded(added)
        dismiss()
      }
      .bare()
    }
  }
}

extension EquipmentForm.Added {
  var notice: String {
    if isPhotoMissing { return "Équipement ajouté sans sa photo : ajoutez-la depuis sa fiche." }
    return count > 1 ? "\(count) équipements ajoutés" : "Équipement ajouté"
  }
}

/// Type du catalogue, ou nom écrit par la personne s'il n'y est pas.
private struct EquipmentKindPicker: View {
  let form: EquipmentForm
  @State private var search = ""
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    Screen {
      Section {
        ForEach(form.types(matching: search)) { type in
          Button {
            choose(.catalog(type))
          } label: {
            HStack(spacing: 12) {
              EquipmentIcon(name: type.name)
              Text(type.name)
                .font(.emphasis)
            }
          }
          .buttonStyle(.open)
          .ruled()
        }
      }
      if !typed.isEmpty {
        Section {
          Button("Utiliser « \(typed) »") { choose(.custom(typed)) }
            .bare()
        } footer: {
          Text("Si votre appareil n'est pas dans la liste.")
        }
      }
    }
    .background(Color(.paper))
    .searchable(
      text: $search, placement: .navigationBarDrawer(displayMode: .always),
      prompt: "Four, chambre froide…"
    )
    .navigationTitle("Type d'équipement")
    .navigationBarTitleDisplayMode(.inline)
  }

  private var typed: String { search.trimmingCharacters(in: .whitespacesAndNewlines) }

  private func choose(_ kind: EquipmentForm.Kind) {
    Task { await form.choose(kind) }
    dismiss()
  }
}
