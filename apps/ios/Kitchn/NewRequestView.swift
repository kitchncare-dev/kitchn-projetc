import KitchnCore
import SwiftUI

/// Nouvelle demande d'intervention, ou brouillon repris. Présentée en feuille.
struct NewRequestView: View {
  /// Frais à relire quand l'un des deux change
  private struct FeeInput: Equatable {
    let isReady: Bool
    let establishmentID: String?
    let urgency: NewRequestForm.Urgency
  }

  private let session: AppSession
  private let organization: Organization
  private let onSaved: @MainActor (NewRequestForm.Outcome) -> Void
  @State private var form: NewRequestForm
  @State private var isConfirming = false
  @State private var isAbandoning = false
  @State private var isAddingEquipment = false
  @Environment(\.dismiss) private var dismiss

  /// `equipment` : la fiche d'où part la demande, s'il y en a une.
  init(
    session: AppSession, organization: Organization, draftID: String? = nil,
    equipment: EquipmentRecord? = nil,
    onSaved: @escaping @MainActor (NewRequestForm.Outcome) -> Void
  ) {
    self.session = session
    self.organization = organization
    self.onSaved = onSaved
    _form = State(
      initialValue: NewRequestForm(
        session: session, organizationID: organization.id, draftID: draftID,
        equipment: equipment))
  }

  var body: some View {
    NavigationStack {
      content
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.paper))
        .navigationTitle(form.isDraft ? "Brouillon" : "Nouvelle demande")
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
    // Verrouillé, l'iPhone interrompt l'envoi d'une vidéo
    .onChange(of: form.isSending) { _, isSending in
      UIApplication.shared.isIdleTimerDisabled = isSending
    }
    .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    .task { await form.load() }
    .task(
      id: FeeInput(
        isReady: form.state == .ready, establishmentID: form.establishmentID, urgency: form.urgency)
    ) {
      if form.state == .ready { await form.refreshFee() }
    }
    .alert("Fermer sans enregistrer ?", isPresented: $isAbandoning) {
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
    case .ready:
      fields
    case .noEstablishment:
      Screen {
        EmptyState(
          "Aucun établissement", icon: "building.2",
          message:
            "Une demande concerne un établissement. Demandez à un responsable de votre organisation de vous y donner accès."
        )
      }
    case .failed(let message):
      FailureScreen(message: message) { await form.load() }
    }
  }

  private var fields: some View {
    Screen {
      if form.canChooseEstablishment { establishment }
      equipment
      problem
      urgency
      PhotoSection(form: form)
      sending
    }
    .scrollDismissesKeyboard(.interactively)
    .disabled(form.isSending)
    .sheet(isPresented: $isAddingEquipment) { newEquipment }
  }

  private var establishment: some View {
    Section {
      MenuField(
        "Établissement", current: form.establishments.name(of: form.establishmentID),
        selection: establishmentID
      ) {
        ForEach(form.establishments) { Text($0.name).tag(Optional($0.id)) }
      }
    }
  }

  private var establishmentID: Binding<String?> {
    Binding {
      form.establishmentID
    } set: { id in
      guard let id else { return }
      Task { await form.choose(establishment: id) }
    }
  }

  private var equipment: some View {
    Section {
      if form.isLoadingEquipment {
        ProgressView()
          .accessibilityLabel("Chargement des équipements")
      } else if form.equipment.isEmpty {
        Text(
          organization.canManageEquipment
            ? "Aucun équipement dans cet établissement."
            : "Aucun équipement dans cet établissement. Demandez à un responsable de l'ajouter."
        )
        .foregroundStyle(Color(.inkMuted))
      } else {
        NavigationLink {
          EquipmentPicker(form: form)
        } label: {
          if let selected = form.selectedEquipment {
            EquipmentLabel(equipment: selected)
          } else {
            Text("Choisir l'équipement")
              .font(.emphasis)
          }
        }
        .buttonStyle(.open)
      }
      if organization.canManageEquipment, !form.isLoadingEquipment {
        Button("Ajouter un équipement") { isAddingEquipment = true }
      }
    } header: {
      Text("Équipement en panne")
    }
  }

  @ViewBuilder private var newEquipment: some View {
    if let establishmentID = form.establishmentID {
      EquipmentFormView(
        session: session, organizationID: organization.id, establishmentID: establishmentID,
        canCreateLibrary: organization.canManageLibraries
      ) { added in
        Task {
          await form.didAdd(equipmentID: added.equipmentID)
          if added.isPhotoMissing { form.report(added.notice) }
        }
      }
    }
  }

  private var problem: some View {
    Section {
      ScrollView(.horizontal) {
        HStack(spacing: 8) {
          ForEach(form.symptoms, id: \.self) { symptom in
            Button(symptom) { form.add(symptom: symptom) }
              .buttonStyle(.chip)
          }
        }
      }
      .scrollIndicators(.hidden)
      LabeledField("Description") {
        TextField("Description", text: $form.description, axis: .vertical)
          .lineLimit(4...10)
      }
    } header: {
      Text("Que se passe-t-il ?")
    } footer: {
      Text("Ce que vous constatez, depuis quand, un code d'erreur s'il s'affiche.")
    }
  }

  private var urgency: some View {
    Section("Urgence") {
      ChoiceCards(
        selection: $form.urgency, options: Array(NewRequestForm.Urgency.allCases)
      ) { urgency in
        VStack(alignment: .leading, spacing: 2) {
          Text(urgency.label)
            .font(.emphasis)
          Text(urgency.hint)
            .font(.meta)
            .foregroundStyle(Color(.inkMuted))
        }
      }
      if form.urgency == .scheduled {
        DatePicker("Passage", selection: $form.scheduledFor, in: form.scheduleRange)
          // L'établissement est en Île-de-France, où que soit le téléphone
          .environment(\.timeZone, .paris)
          .dateField("Passage")
      }
    }
  }

  private var sending: some View {
    Section {
      LabeledContent("Frais de déplacement", value: form.travelFee ?? "calculés à l'envoi")
      if let error = form.error { FormError(message: error) }
      if let progress = form.progress {
        Text(progress)
          .foregroundStyle(Color(.inkMuted))
      }
      PrimaryButton("Envoyer la demande", isRunning: form.isSending) {
        if form.isComplete() { isConfirming = true }
      }
      .bare()
      .alert("Envoyer la demande ?", isPresented: $isConfirming) {
        Button("Envoyer maintenant") { save(submitting: true) }
        Button("Relire", role: .cancel) {}
      } message: {
        Text(confirmation)
      }
      Button("Garder en brouillon") { save(submitting: false) }
        .bare()
    }
  }

  private var confirmation: String {
    let notice =
      "Les techniciens sont prévenus tout de suite, et la demande ne pourra plus être modifiée."
    return form.travelFee.map { "Frais de déplacement : \($0). \(notice)" } ?? notice
  }

  private func save(submitting: Bool) {
    Task {
      guard let outcome = await form.save(submitting: submitting) else { return }
      onSaved(outcome)
      dismiss()
    }
  }
}

/// Choix de l'équipement : les plus souvent en panne d'abord, recherche par nom, marque ou emplacement.
private struct EquipmentPicker: View {
  let form: NewRequestForm
  @State private var search = ""
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    Screen {
      if found.isEmpty { NoResult(search: search) }
      ForEach(found) { equipment in
        let isChosen = equipment.id == form.equipmentID
        Button {
          form.equipmentID = equipment.id
          dismiss()
        } label: {
          ChoiceCard(isChosen: isChosen) { EquipmentLabel(equipment: equipment) }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isChosen ? .isSelected : [])
        .bare()
      }
    }
    .background(Color(.paper))
    .searchable(text: $search, prompt: "Nom, marque ou emplacement")
    .navigationTitle("Équipement")
    .navigationBarTitleDisplayMode(.inline)
  }

  private var found: [Equipment] { form.equipment.matching(search) }
}
