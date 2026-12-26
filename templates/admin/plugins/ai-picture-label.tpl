<div class="acp-page-container">
	<!-- IMPORT admin/partials/settings/header.tpl -->

	<div class="row m-0">
		<div id="spy-container" class="col-12 col-md-8 px-0 mb-4" tabindex="0">
			<form role="form" class="ai-picture-label-settings">
				<p>[[ai-picture-label:intro]]</p>
				<div class="mb-3">
					<label class="form-label" for="generated">[[ai-picture-label:words-generated]]</label>
					<input type="text" id="generated" name="generated" class="form-control" maxlength="80" placeholder="[[ai-picture-label:generated]]">
				</div>
				<div class="mb-3">
					<label class="form-label" for="altered">[[ai-picture-label:words-altered]]</label>
					<input type="text" id="altered" name="altered" class="form-control" maxlength="80" placeholder="[[ai-picture-label:altered]]">
				</div>
				<div class="form-check form-switch">
					<input type="checkbox" class="form-check-input" id="onlyGenerated" name="onlyGenerated">
					<label class="form-check-label" for="onlyGenerated">[[ai-picture-label:only-generated]]</label>
				</div>
			</form>
		</div>
	</div>
</div>
